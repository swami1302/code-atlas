import json
import logging
from collections.abc import AsyncIterator
from typing import Annotated
from uuid import UUID

import openai
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.sse import EventSourceResponse, ServerSentEvent
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import distinct_on, insert
from sqlalchemy.ext.asyncio import AsyncSession

import retrieval
from agent import Answer, ToolCall, ToolDone, run_agent
from config import settings
from db import engine, get_session
from errors import register_error_handlers
from github import RepoError, resolve_repo
from jobs import enqueue_index
from log import setup_logging
from models import IndexJob, Repository, RepoSnapshot
from schemas import AddRepoRequest, ApiResponse, AskRequest, RepoResponse

setup_logging("api")
logger = logging.getLogger(__name__)

app = FastAPI()
register_error_handlers(app)
# Lets the frontend's pages read our responses: to a browser, port 3000 and port 8000
# are different sites. It only adds headers, so the SSE stream is not buffered.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

# One shared client; it keeps its own connection pool to Upstash.
redis = Redis.from_url(settings.redis_url)

Session = Annotated[AsyncSession, Depends(get_session)]


@app.get("/health")
async def health() -> ApiResponse[dict[str, str]]:
    # Cheapest query: proves pool, network, SSL and login to Neon all work
    async with engine.connect() as conn:
        await conn.execute(text("select 1"))
    # PING proves network, TLS and auth to Upstash
    await redis.ping()
    return ApiResponse(message="Healthy", data={"database": "ok", "redis": "ok"})


# Message per job state. Only GET shows "failed": POST resets it to "queued" first.
REPO_MESSAGES = {
    "queued": "Repository queued for indexing",
    "processing": "Repository is being indexed",
    "completed": "Repository already indexed",
    "failed": "Indexing failed",
}


# 202 Accepted: the indexing itself happens later, in the worker
@app.post("/repos", status_code=status.HTTP_202_ACCEPTED)
async def add_repo(
    body: AddRepoRequest, session: Session, response: Response
) -> ApiResponse[RepoResponse]:
    try:
        ref = await resolve_repo(body.url)
    except RepoError as e:
        logger.warning("Rejected repo %s: %s", body.url, e)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e

    # Upserts: the UNIQUE constraints make re-submitting the same repo/commit reuse
    # the existing rows. DO UPDATE (not DO NOTHING) so RETURNING always gives the id.
    repository_id = await session.scalar(
        insert(Repository)
        .values(owner=ref.owner, name=ref.name, default_branch=ref.default_branch)
        .on_conflict_do_update(
            index_elements=[Repository.owner, Repository.name],
            set_={"default_branch": ref.default_branch},
        )
        .returning(Repository.id)
    )
    snapshot_id = await session.scalar(
        insert(RepoSnapshot)
        .values(repository_id=repository_id, commit_sha=ref.commit_sha)
        .on_conflict_do_update(
            index_elements=[RepoSnapshot.repository_id, RepoSnapshot.commit_sha],
            set_={"commit_sha": ref.commit_sha},
        )
        .returning(RepoSnapshot.id)
    )
    # One job per snapshot; RETURNING IndexJob gives the whole row as an ORM object
    job = await session.scalar(
        insert(IndexJob)
        .values(snapshot_id=snapshot_id)
        .on_conflict_do_update(
            index_elements=[IndexJob.snapshot_id],
            set_={"snapshot_id": snapshot_id},
        )
        .returning(IndexJob)
    )
    # Re-submitting a failed snapshot is the retry
    if job.state == "failed":
        job.state, job.error = "queued", None
    await session.commit()

    # Only after the commit, so the worker never gets a job whose row isn't saved.
    # Every unfinished job goes to BullMQ again; BullMQ ignores the jobId while that
    # job is still waiting, running or between retries. So a re-submit heals a job
    # lost from Redis: Redis was down at enqueue, or a killed worker left the row
    # stuck at processing after BullMQ failed the job as stalled.
    if job.state == "completed":
        response.status_code = status.HTTP_200_OK
    else:
        await enqueue_index(snapshot_id)

    logger.info(
        "%s/%s at %s: job %s (snapshot %s)",
        ref.owner,
        ref.name,
        ref.commit_sha[:7],
        job.state,
        snapshot_id,
    )
    return ApiResponse(
        message=REPO_MESSAGES[job.state],
        data=RepoResponse(
            repository_id=repository_id,
            owner=ref.owner,
            name=ref.name,
            default_branch=ref.default_branch,
            snapshot_id=snapshot_id,
            commit_sha=ref.commit_sha,
            job_id=job.id,
            state=job.state,
        ),
    )


# Every repo with its newest snapshot and that snapshot's job. DISTINCT ON keeps the
# first row of each repo; the ORDER BY makes that the newest snapshot, and lists the
# newest repos first (uuidv7 ids sort by time). It doesn't use current_snapshot_id:
# that stays empty until the first indexing is done.
NEWEST_SNAPSHOTS = (
    select(Repository, RepoSnapshot, IndexJob)
    .join(RepoSnapshot, RepoSnapshot.repository_id == Repository.id)
    .join(IndexJob, IndexJob.snapshot_id == RepoSnapshot.id)
    .ext(distinct_on(Repository.id))
    .order_by(Repository.id.desc(), RepoSnapshot.created_at.desc())
)


def repo_response(
    repo: Repository, snapshot: RepoSnapshot, job: IndexJob
) -> RepoResponse:
    return RepoResponse(
        repository_id=repo.id,
        owner=repo.owner,
        name=repo.name,
        default_branch=repo.default_branch,
        snapshot_id=snapshot.id,
        commit_sha=snapshot.commit_sha,
        job_id=job.id,
        state=job.state,
    )


# The home page's list, in any state: the UI shows which ones are still indexing
@app.get("/repos")
async def list_repos(session: Session) -> ApiResponse[list[RepoResponse]]:
    rows = await session.execute(NEWEST_SNAPSHOTS)
    return ApiResponse(
        message="Repositories", data=[repo_response(*row) for row in rows]
    )


# The home page polls this while a repo is being indexed
@app.get("/repos/{owner}/{name}")
async def get_repo(
    owner: str, name: str, session: Session
) -> ApiResponse[RepoResponse]:
    result = await session.execute(
        NEWEST_SNAPSHOTS.where(Repository.owner == owner, Repository.name == name)
    )
    row = result.first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, f"{owner}/{name} not found")
    data = repo_response(*row)
    return ApiResponse(message=REPO_MESSAGES[data.state], data=data)


async def indexed_snapshot(owner: str, name: str) -> UUID:
    """The repo's current snapshot. A dependency, so it runs before the stream
    starts: an unknown repo still gets a normal JSON 404, not a broken stream."""
    snapshot_id = await retrieval.current_snapshot_id(f"{owner}/{name}")
    if snapshot_id is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"{owner}/{name} not found or not indexed yet"
        )
    return snapshot_id


def to_sse(event: ToolCall | ToolDone | Answer, repo: str) -> ServerSentEvent:
    """One agent event as one SSE message: an event name plus a JSON payload."""
    match event:
        case ToolCall(name, arguments):
            try:  # an object, so the UI can show "Searching <query>" directly
                args = json.loads(arguments or "{}")
            except json.JSONDecodeError:  # the LLM's broken JSON, passed on as text
                args = arguments
            data = {"name": name, "arguments": args}
            return ServerSentEvent(event="tool_call", data=data)
        case ToolDone(name, labels, note):
            data = {"name": name, "labels": labels, "note": note}
            return ServerSentEvent(event="tool_done", data=data)
        case Answer() as answer:
            citations = {
                label: {
                    "path": s.path,
                    "start_line": s.start_line,
                    "end_line": s.end_line,
                    # Pinned to the commit: shows the code as it was when cited
                    "url": f"https://github.com/{repo}/blob/{answer.commit_sha}/"
                    f"{s.path}#L{s.start_line}-L{s.end_line}",
                    "text": s.text,
                }
                for label, s in answer.citations.items()
            }
            data = {
                "text": answer.text,
                "stopped_by": answer.stopped_by,
                "citations": citations,
                "unknown_citations": answer.unknown_citations,
            }
            return ServerSentEvent(event="answer", data=data)


def error_event(error: Exception) -> ServerSentEvent:
    """The stream's last message when answering fails. The status (200) is already
    sent, so the failure travels as an event; no internals reach the user."""
    retryable = True
    if isinstance(error, openai.RateLimitError):
        message = "The AI model is rate-limited. Try again in a minute."
    elif isinstance(error, (openai.APIConnectionError, openai.InternalServerError)):
        # APIConnectionError includes timeouts; InternalServerError is any 5xx
        message = "The AI model is unavailable right now. Try again shortly."
    else:  # our own bug: trying again won't help
        message, retryable = "Something went wrong while answering.", False
    return ServerSentEvent(
        event="error", data={"message": message, "retryable": retryable}
    )


# Streams the agent's steps as they happen, then exactly one answer or error event.
# FastAPI's built-in SSE: the generator's yields become SSE messages, with
# keep-alive pings every 15s. If the client disconnects, the generator is
# cancelled, which stops the agent before its next LLM call.
@app.post("/repos/{owner}/{name}/ask", response_class=EventSourceResponse)
async def ask(
    owner: str,
    name: str,
    body: AskRequest,
    snapshot_id: Annotated[UUID, Depends(indexed_snapshot)],
) -> AsyncIterator[ServerSentEvent]:
    logger.info("Ask %s/%s (single_shot=%s)", owner, name, body.single_shot)
    try:
        async for event in run_agent(snapshot_id, body.question, body.single_shot):
            yield to_sse(event, f"{owner}/{name}")
    except Exception as e:  # not CancelledError: a disconnect still stops everything
        logger.exception("Ask %s/%s failed", owner, name)
        yield error_event(e)
