import json
import logging
from collections import defaultdict
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Annotated
from uuid import UUID

import openai
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.sse import EventSourceResponse, ServerSentEvent
from redis.asyncio import Redis
from sqlalchemy import select, text
from sqlalchemy.dialects.postgresql import distinct_on, insert

import auth
import conversations
import limits
import retrieval
from agent import Answer, ToolCall, ToolDone, run_agent
from auth import CurrentUserId
from config import settings
from db import Session, engine
from errors import register_error_handlers
from github import RepoError, resolve_repo
from jobs import enqueue_index
from log import setup_logging
from mcp_server import mcp
from models import (
    Conversation,
    IndexJob,
    Message,
    Repository,
    RepoSnapshot,
    ToolCallLog,
)
from schemas import (
    AddRepoRequest,
    AnswerResponse,
    ApiResponse,
    AskRequest,
    ConversationResponse,
    MessageResponse,
    RepoResponse,
    StepResponse,
)

setup_logging("api")
logger = logging.getLogger(__name__)


# Runs around the app's whole life. The MCP server's session manager must be running
# before /mcp gets a request; a mounted app's own lifespan is never run, so ours runs it.
@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    async with mcp.session_manager.run():
        yield


app = FastAPI(lifespan=lifespan)
register_error_handlers(app)
app.include_router(auth.router)
# The MCP server (mcp_server.py): the agent's tools for MCP clients, at /mcp. A
# route, not app.mount("/mcp"): a mount answers /mcp with a redirect to /mcp/, which
# some MCP clients don't follow. The path reaches the MCP app unchanged, and its own
# endpoint is /mcp too. Built also when it is off, because lifespan needs the session
# manager this creates; without the route, nobody can reach it.
mcp_app = mcp.streamable_http_app()
if settings.mcp_enabled:
    app.add_route("/mcp", mcp_app, include_in_schema=False)
# Lets the frontend's pages read our responses: to a browser, port 3000 and port 8000
# are different sites. It only adds headers, so the SSE stream is not buffered.
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_url],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
    # Lets the browser send the sign-in cookies along (auth.py)
    allow_credentials=True,
)

# One shared client; it keeps its own connection pool to Upstash.
redis = Redis.from_url(settings.redis_url)

# Every repo and chat route needs a signed-in user, or it answers 401. A route that uses
# the user's id takes a CurrentUserId; the others get dependencies=SIGNED_IN, which is
# the same check. Repos are shared by all users, chats are private to their owner.
SIGNED_IN = [Depends(auth.current_user_id)]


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
    body: AddRepoRequest, session: Session, response: Response, user_id: CurrentUserId
) -> ApiResponse[RepoResponse]:
    try:
        ref = await resolve_repo(body.url)
    except RepoError as e:
        logger.warning("Rejected repo %s: %s", body.url, e)
        raise HTTPException(status.HTTP_400_BAD_REQUEST, str(e)) from e
    await limits.check_repo(session, user_id, ref)

    # Upserts: the UNIQUE constraints make re-submitting the same repo/commit reuse
    # the existing rows. DO UPDATE (not DO NOTHING) so RETURNING always gives a row.
    repo = await session.scalar(
        insert(Repository)
        .values(owner=ref.owner, name=ref.name, default_branch=ref.default_branch)
        .on_conflict_do_update(
            index_elements=[Repository.owner, Repository.name],
            set_={"default_branch": ref.default_branch},
        )
        .returning(Repository)
    )
    snapshot = await session.scalar(
        insert(RepoSnapshot)
        .values(repository_id=repo.id, commit_sha=ref.commit_sha)
        .on_conflict_do_update(
            index_elements=[RepoSnapshot.repository_id, RepoSnapshot.commit_sha],
            set_={"commit_sha": ref.commit_sha},
        )
        .returning(RepoSnapshot)
    )
    # One job per snapshot. An existing job keeps its requested_by: the first user who
    # added this commit.
    job = await session.scalar(
        insert(IndexJob)
        .values(snapshot_id=snapshot.id, requested_by=user_id)
        .on_conflict_do_update(
            index_elements=[IndexJob.snapshot_id],
            set_={"snapshot_id": snapshot.id},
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
        await enqueue_index(snapshot.id)

    logger.info(
        "%s/%s at %s: job %s (snapshot %s)",
        ref.owner,
        ref.name,
        ref.commit_sha[:7],
        job.state,
        snapshot.id,
    )
    return ApiResponse(
        message=REPO_MESSAGES[job.state], data=repo_response(repo, snapshot, job)
    )


# Every repo with its newest snapshot and that snapshot's job. DISTINCT ON keeps the
# first row of each repo; the ORDER BY makes that the newest snapshot, and lists the
# newest repos first (uuidv7 ids sort by time). It doesn't use current_snapshot_id:
# that stays empty until the first indexing is done or paused.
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
        # Only worker.py's pause() leaves a reason on a queued job
        paused=job.state == "queued" and job.error is not None,
    )


# The home page's list, in any state: the UI shows which ones are still indexing
@app.get("/repos", dependencies=SIGNED_IN)
async def list_repos(session: Session) -> ApiResponse[list[RepoResponse]]:
    rows = await session.execute(NEWEST_SNAPSHOTS)
    return ApiResponse(
        message="Repositories", data=[repo_response(*row) for row in rows]
    )


# The home page polls this while a repo is being indexed
@app.get("/repos/{owner}/{name}", dependencies=SIGNED_IN)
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


# The sidebar's list: the user's own chats about the repo, newest first (uuidv7 ids
# sort by time). Only titles: a chat's messages load when it is opened. An unknown repo
# gives an empty list; the page's GET /repos/{owner}/{name} already reports a 404.
@app.get("/repos/{owner}/{name}/conversations")
async def list_conversations(
    owner: str, name: str, session: Session, user_id: CurrentUserId
) -> ApiResponse[list[ConversationResponse]]:
    rows = await session.scalars(
        select(Conversation)
        .join(Repository, Repository.id == Conversation.repository_id)
        .where(
            Conversation.user_id == user_id,
            Repository.owner == owner,
            Repository.name == name,
        )
        .order_by(Conversation.id.desc())
    )
    return ApiResponse(
        message="Conversations",
        data=[ConversationResponse.model_validate(row) for row in rows],
    )


# An old chat, redrawn: every message with its steps, answer and citations, oldest
# first. Two queries (messages, then all their tool calls), not one per message.
@app.get("/conversations/{conversation_id}/messages")
async def list_messages(
    conversation_id: UUID, session: Session, user_id: CurrentUserId
) -> ApiResponse[list[MessageResponse]]:
    messages = await session.scalars(
        select(Message)
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(Conversation.id == conversation_id, Conversation.user_id == user_id)
        .order_by(Message.id)
    )
    messages = messages.all()
    # A chat is saved together with its first message, so no messages: no such chat, or
    # someone else's. The same 404 for both, so it doesn't reveal that the chat exists.
    if not messages:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")

    calls = await session.scalars(
        select(ToolCallLog)
        .join(Message, Message.id == ToolCallLog.message_id)
        .where(Message.conversation_id == conversation_id)
        .order_by(ToolCallLog.position)
    )
    steps = defaultdict(list)  # message id -> its steps, in order
    for call in calls:
        steps[call.message_id].append(
            StepResponse(
                name=call.name,
                arguments=call.arguments,
                labels=[result["label"] for result in call.results],
                note=call.note,
            )
        )

    data = [
        MessageResponse(
            id=m.id,
            question=m.question,
            status=m.status,
            steps=steps[m.id],
            answer=AnswerResponse(
                text=m.answer,
                stopped_by=m.stopped_by,
                citations=m.citations,
                usage=m.usage,
            )
            if m.status == "done"
            else None,
            error=m.error,
        )
        for m in messages
    ]
    return ApiResponse(message="Messages", data=data)


async def indexed_snapshot(owner: str, name: str) -> UUID:
    """The repo's current snapshot. A dependency, so it runs before the stream
    starts: an unknown repo still gets a normal JSON 404, not a broken stream."""
    snapshot_id = await retrieval.current_snapshot_id(f"{owner}/{name}")
    if snapshot_id is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND, f"{owner}/{name} not found or not indexed yet"
        )
    return snapshot_id


async def saved_question(
    body: AskRequest,
    snapshot_id: Annotated[UUID, Depends(indexed_snapshot)],
    user_id: CurrentUserId,
) -> Message:
    """The question, saved. A dependency for the same reason as indexed_snapshot: an
    unknown conversation, or someone else's, gets a JSON 404."""
    message = await conversations.save_question(
        user_id, snapshot_id, body.question, body.conversation_id
    )
    if message is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return message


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
                "usage": {
                    "input_tokens": answer.input_tokens,
                    "total_tokens": answer.total_tokens,
                },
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


# Streams one started event, the agent's steps as they happen, then exactly one answer
# or error event.
# FastAPI's built-in SSE: the generator's yields become SSE messages, with
# keep-alive pings every 15s. If the client disconnects, the generator is
# cancelled, which stops the agent before its next LLM call.
# SIGNED_IN runs before the other dependencies: for a visitor who isn't signed in,
# nothing is looked up or saved.
@app.post(
    "/repos/{owner}/{name}/ask",
    response_class=EventSourceResponse,
    dependencies=SIGNED_IN,
)
async def ask(
    owner: str,
    name: str,
    body: AskRequest,
    snapshot_id: Annotated[UUID, Depends(indexed_snapshot)],
    message: Annotated[Message, Depends(saved_question)],
) -> AsyncIterator[ServerSentEvent]:
    logger.info("Ask %s/%s (single_shot=%s)", owner, name, body.single_shot)
    # Which chat this is: the UI needs the id of a new one
    started = {"conversation_id": str(message.conversation_id)}
    yield ServerSentEvent(event="started", data=started)

    calls: list[dict] = []
    results: list[ToolDone] = []
    try:
        # A new chat has no history to load
        history = (
            await conversations.load_history(body.conversation_id)
            if body.conversation_id
            else []
        )
        async for event in run_agent(
            snapshot_id, body.question, body.single_shot, history
        ):
            sse = to_sse(event, f"{owner}/{name}")
            match event:
                case ToolCall():
                    calls.append(sse.data)
                case ToolDone():
                    results.append(event)
                case Answer():  # saved before it is sent: what the user saw is saved
                    await conversations.save_result(
                        message.id, calls, results, answer=sse.data
                    )
            yield sse
    except Exception as e:  # not CancelledError: a disconnect still stops everything
        logger.exception("Ask %s/%s failed", owner, name)
        sse = error_event(e)
        await conversations.save_result(message.id, calls, results, error=sse.data)
        yield sse
