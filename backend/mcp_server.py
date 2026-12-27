import logging
import time
from typing import Annotated
from uuid import UUID

from mcp.server import MCPServer
from mcp.server.mcpserver.exceptions import ToolError
from mcp.types import ToolAnnotations
from pydantic import Field
from sqlalchemy import func, select

import tools
from config import settings
from db import SessionLocal
from github import RepoError, parse_github_url
from models import IndexJob, Repository, RepoSnapshot

# The agent's three tools, served over MCP so any MCP client (Claude Code, Claude
# Desktop, Cursor) can search an indexed repo. Same functions as the agent's, same
# text out; the client's own LLM does the reasoning. Mounted in main.py at /mcp.
# No auth yet: every indexed repo is public. Private repos (Phase 4) need it.

logger = logging.getLogger(__name__)

mcp = MCPServer(
    "code-atlas",
    instructions=(
        "Search GitHub repositories indexed by Code Atlas. Every tool takes the repo "
        "as owner/name or its URL; when working inside a clone, get it from "
        "`git remote get-url origin`. Results come from the indexed commit (shown "
        "on the first line), not from local, uncommitted changes."
    ),
)

# The descriptions the agent's LLM reads (tools.TOOLS), so both doors steer the same
SPECS = {t["function"]["name"]: t["function"] for t in tools.TOOLS}


def param(tool: str, name: str):
    return Field(
        description=SPECS[tool]["parameters"]["properties"][name]["description"]
    )


Repo = Annotated[
    str,
    Field(
        description="The GitHub repo: owner/name, https://github.com/owner/name or "
        "git@github.com:owner/name.git"
    ),
]
# Clients may skip the "allow this tool?" prompt for tools that change nothing
READ_ONLY = ToolAnnotations(read_only_hint=True)


async def find_snapshot(repo: str) -> tuple[UUID, str]:
    """The repo's current snapshot and a header naming it ("owner/name @ 3f9c2e1").
    Raises ToolError with what to do next, which the client's LLM reads."""
    try:
        owner, name = parse_github_url(repo)
    except RepoError as e:
        raise ToolError(str(e)) from None
    async with SessionLocal() as session:
        # Case-insensitive: GitHub is, and a clone's remote may differ in case
        row = (
            await session.execute(
                select(Repository, RepoSnapshot.commit_sha)
                .outerjoin(
                    RepoSnapshot, RepoSnapshot.id == Repository.current_snapshot_id
                )
                .where(
                    func.lower(Repository.owner) == owner.lower(),
                    func.lower(Repository.name) == name.lower(),
                )
            )
        ).first()
        if row is None:
            # ponytail: lists every indexed repo; cap or search it once there are many
            indexed = await session.execute(
                select(Repository.owner, Repository.name)
                .where(Repository.current_snapshot_id.is_not(None))
                .order_by(Repository.owner, Repository.name)
            )
            names = ", ".join(f"{o}/{n}" for o, n in indexed) or "none yet"
            raise ToolError(
                f"{owner}/{name} is not indexed. Add it at {settings.frontend_url}/repos "
                f"(paste https://github.com/{owner}/{name}), wait until it is ready, "
                f"then try again. Indexed repos: {names}."
            )
        found, sha = row
        if sha is None:
            # Not searchable yet: its first indexing is running or failed
            state = await session.scalar(
                select(IndexJob.state)
                .join(RepoSnapshot, RepoSnapshot.id == IndexJob.snapshot_id)
                .where(RepoSnapshot.repository_id == found.id)
                .order_by(RepoSnapshot.created_at.desc())
                .limit(1)
            )
            full = f"{found.owner}/{found.name}"
            if state in ("failed", "cancelled"):
                raise ToolError(
                    f"Indexing {full} was stopped ({state}). Add it again at "
                    f"{settings.frontend_url}/repos to continue."
                )
            raise ToolError(f"{full} is still being indexed; try again in a minute.")
    return found.current_snapshot_id, f"{found.owner}/{found.name} @ {sha[:7]}"


async def run(function, repo: str, **args) -> str:
    """Call one of the agent's tools on the repo's snapshot, as the text the agent
    reads (without the [c1] labels: the client's LLM cites file:line itself)."""
    snapshot_id, header = await find_snapshot(repo)
    start = time.perf_counter()
    result = await function(snapshot_id, **args)
    # Not saved in tool_call_logs: that table judges our agent's answers, and an
    # MCP call has no answer on our side
    logger.info(
        "MCP %s %s %s: %d snippets in %.1fs",
        function.__name__,
        header,
        args,
        len(result.snippets),
        time.perf_counter() - start,
    )
    return f"{header}\n\n{tools.format_result(result)}"


def tool(name: str):
    """Registers an MCP tool with the agent's description for it. structured_output
    =False: plain text only, the same the agent's LLM reads. A JSON copy would cost
    the client's LLM more tokens and help no one today."""
    return mcp.tool(
        description=SPECS[name]["description"],
        annotations=READ_ONLY,
        structured_output=False,
    )


@tool("search_code")
async def search_code(
    repo: Repo, query: Annotated[str, param("search_code", "query")]
) -> str:
    return await run(tools.search_code, repo, query=query)


@tool("read_file")
async def read_file(
    repo: Repo,
    path: Annotated[str, param("read_file", "path")],
    start: Annotated[int, param("read_file", "start")] = 1,
    end: Annotated[int | None, param("read_file", "end")] = None,
) -> str:
    return await run(tools.read_file, repo, path=path, start=start, end=end)


@tool("grep")
async def grep(repo: Repo, pattern: Annotated[str, param("grep", "pattern")]) -> str:
    return await run(tools.grep, repo, pattern=pattern)
