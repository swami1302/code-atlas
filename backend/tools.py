import asyncio
import sys
from dataclasses import dataclass, field
from uuid import UUID

from sqlalchemy import func, select, text
from sqlalchemy.exc import DBAPIError

import retrieval
from db import SessionLocal, engine
from models import Chunk

# The agent's tools: search_code, read_file and grep over one snapshot's chunks.
# Plain async functions; the agent loop calls them directly and the MCP server
# will wrap the same functions. Every tool returns a ToolResult, so labelling,
# citations and formatting work the same for all three. The snapshot is fixed by
# our code before the loop starts: the LLM never sees or passes it.

# Caps on what one call puts into the LLM's context
MAX_LINES = 200  # read_file
MAX_MATCHES = 50  # grep


@dataclass
class Snippet:
    """One piece of evidence: lines start_line to end_line of a file."""

    path: str
    start_line: int
    end_line: int
    text: str


@dataclass
class ToolResult:
    snippets: list[Snippet] = field(default_factory=list)
    # Told to the LLM after the snippets: a cut-off ("showing 1-200 of 850 lines")
    # or an error ("File not found"). Errors are returned, never raised, so the
    # LLM can adjust and try again.
    note: str = ""


async def search_code(snapshot_id: UUID, query: str) -> ToolResult:
    """The hybrid search (vector + keyword, fused with RRF) as a tool."""
    results = await retrieval.search(snapshot_id, query)
    return ToolResult(
        [Snippet(r.path, r.start_line, r.end_line, r.content) for r in results]
    )


async def read_file(
    snapshot_id: UUID, path: str, start: int = 1, end: int | None = None
) -> ToolResult:
    """Lines start to end of one file (at most MAX_LINES), rebuilt from its
    chunks. Chunks only drop blank lines at their edges, so every line no chunk
    covers is blank."""
    start = max(start, 1)
    end = min(end or start + MAX_LINES - 1, start + MAX_LINES - 1)
    in_file = (Chunk.snapshot_id == snapshot_id, Chunk.path == path)
    async with SessionLocal() as session:
        # The file's last non-blank line; None when no chunk has this path
        total = await session.scalar(select(func.max(Chunk.end_line)).where(*in_file))
        if total is None:
            return ToolResult(note=f"File not found: {path}")
        # Only the chunks overlapping start..end
        chunks = await session.execute(
            select(Chunk.start_line, Chunk.content).where(
                *in_file, Chunk.start_line <= end, Chunk.end_line >= start
            )
        )
    end = min(end, total)
    if start > end:
        return ToolResult(note=f"No lines {start}-{end}: {path} has {total} lines")

    lines = [""] * (end - start + 1)  # gaps stay blank
    for chunk_start, content in chunks:
        for n, line in enumerate(content.split("\n"), start=chunk_start):
            if start <= n <= end:
                lines[n - start] = line
    note = (
        f"Lines {start}-{end} of {total}; ask for more with start={end + 1}."
        if end < total
        else ""
    )
    return ToolResult([Snippet(path, start, end, "\n".join(lines))], note)


# Each chunk split into lines (WITH ORDINALITY numbers them 1, 2, ...), keeping
# the lines that match. ~* is a case-insensitive regex match. The '\n' is a regex
# (newline), not a string escape. LIMIT is one over the cap: a 51st row only
# says "there are more".
GREP = text(r"""
    SELECT path, start_line + n - 1 AS line_no, line
    FROM chunks, regexp_split_to_table(content, '\n') WITH ORDINALITY AS t(line, n)
    WHERE snapshot_id = :snapshot_id AND line ~* :pattern
    ORDER BY path, line_no
    LIMIT :limit
""")
# Postgres errors the LLM caused and can fix: a bad pattern or a too-slow one
INVALID_REGEX = "2201B"
QUERY_CANCELED = "57014"


async def grep(snapshot_id: UUID, pattern: str) -> ToolResult:
    """Lines matching a regex (PostgreSQL syntax, case-insensitive), at most
    MAX_MATCHES, as one-line snippets."""
    # LLMs write \b for a word boundary (Python, ripgrep); Postgres calls it \y
    # and reads \b as a backspace, which would silently match nothing
    pattern = pattern.replace(r"\b", r"\y")
    async with SessionLocal() as session:
        # A regex can be slow on purpose or by accident; LOCAL: this query only
        await session.execute(text("SET LOCAL statement_timeout = '5s'"))
        try:
            rows = (
                await session.execute(
                    GREP,
                    {
                        "snapshot_id": snapshot_id,
                        "pattern": pattern,
                        "limit": MAX_MATCHES + 1,
                    },
                )
            ).all()
        except DBAPIError as e:
            code = getattr(e.orig, "sqlstate", None)
            if code == INVALID_REGEX:
                return ToolResult(note=f"Invalid pattern: {e.orig}")
            if code == QUERY_CANCELED:
                return ToolResult(note="Pattern too slow (over 5s); use a simpler one.")
            raise  # anything else is our bug or the database, not the LLM's
    snippets = [Snippet(row.path, row.line_no, row.line_no, row.line) for row in rows]
    if len(snippets) > MAX_MATCHES:
        return ToolResult(
            snippets[:MAX_MATCHES],
            f"More than {MAX_MATCHES} matches, showing the first {MAX_MATCHES}; "
            "narrow the pattern.",
        )
    return ToolResult(snippets)


# What the LLM reads to decide which tool to call and with what arguments
# (OpenAI tool format, which OpenRouter uses). The descriptions steer the choice.
TOOLS = [
    {
        "type": "function",
        "function": {
            "name": "search_code",
            "description": (
                "Search the repository by meaning and keywords. Returns the 8 most "
                "relevant code snippets with file paths and line numbers. Start "
                "here when you don't know where something lives."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "What to find, in words or code names, e.g. "
                        "'where are auth tokens refreshed'",
                    }
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "read_file",
            "description": (
                f"Read lines of one file, at most {MAX_LINES} per call. Use it to "
                "see the code around a snippet, or a whole small file."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "path": {
                        "type": "string",
                        "description": "Full path as shown in results, e.g. "
                        "'frontend/src/store.ts'",
                    },
                    "start": {
                        "type": "integer",
                        "description": "First line, default 1",
                    },
                    "end": {"type": "integer", "description": "Last line (inclusive)"},
                },
                "required": ["path"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "grep",
            "description": (
                "Find lines matching a regular expression (case-insensitive) in "
                "every file. Use it for exact names: where a function is defined "
                f"or used. Returns at most {MAX_MATCHES} matching lines."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "pattern": {
                        "type": "string",
                        "description": r"e.g. 'useAuthStore' or 'def \w+_user'",
                    }
                },
                "required": ["pattern"],
            },
        },
    },
]
# The functions behind the names in TOOLS
FUNCTIONS = {"search_code": search_code, "read_file": read_file, "grep": grep}


def format_result(result: ToolResult, labels: list[str] | None = None) -> str:
    """The text the LLM reads. Every line carries its number, so the LLM can cite
    exact lines. labels: one per snippet (c1, c2, ...), given by the agent loop
    so the answer can cite [c1]; None leaves them out (MCP)."""
    blocks = []
    labels = labels or [None] * len(result.snippets)
    for label, s in zip(labels, result.snippets, strict=True):
        lines = (
            f"{s.start_line}-{s.end_line}"
            if s.end_line > s.start_line
            else s.start_line
        )
        header = f"[{label}] {s.path}:{lines}" if label else f"{s.path}:{lines}"
        numbered = [
            f"{n}│ {line}"
            for n, line in enumerate(s.text.split("\n"), start=s.start_line)
        ]
        blocks.append("\n".join([header, *numbered]))
    if result.note:
        blocks.append(result.note)
    return "\n\n".join(blocks) or "No results."


async def main(repo: str, name: str, *args: str) -> None:
    snapshot_id = await retrieval.current_snapshot_id(repo)
    if snapshot_id is None:
        sys.exit(f"{repo}: not indexed yet")
    # read_file's start and end arrive as text
    values = [args[0], *map(int, args[1:])] if name == "read_file" else args
    print(format_result(await FUNCTIONS[name](snapshot_id, *values)))
    await engine.dispose()  # close pooled connections before the loop ends


if __name__ == "__main__":
    # Self-check for the formatter: python tools.py
    result = ToolResult(
        [Snippet("a.py", 3, 4, "def f():\n    pass"), Snippet("b.py", 9, 9, "x = 1")],
        note="more than 50 matches, narrow the pattern",
    )
    assert format_result(result, ["c1", "c2"]) == (
        "[c1] a.py:3-4\n3│ def f():\n4│     pass\n\n"
        "[c2] b.py:9\n9│ x = 1\n\n"
        "more than 50 matches, narrow the pattern"
    )
    assert format_result(result).startswith("a.py:3-4\n")  # no labels (MCP)
    assert format_result(ToolResult()) == "No results."

    # Try a tool, calls the real DB (and API for search_code):
    # python tools.py owner/name search_code "auth context"
    # python tools.py owner/name read_file frontend/src/store.ts 1 40
    # python tools.py owner/name grep "useAuth\w*"
    if len(sys.argv) > 3:
        asyncio.run(main(*sys.argv[1:]))
