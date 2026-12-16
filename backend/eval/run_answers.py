import asyncio
import json
import sys
import time
from dataclasses import asdict
from datetime import UTC, datetime
from pathlib import Path
from uuid import UUID

import openai
from google.genai.errors import APIError
from sqlalchemy import select

import agent
import embedding
import retrieval
from config import settings
from db import SessionLocal, engine
from eval.prompts import GREP_ONLY_PROMPT, SINGLE_SHOT_PROMPT
from models import RepoSnapshot

# Asks every benchmark question with three strategies and saves the answers, to be
# graded later. Finished runs are skipped, so after a crash or a rate limit the same
# command continues where it stopped.
#
#   docker compose exec backend python -m eval.run_answers workflow_automation round1

EVAL_DIR = Path(__file__).parent
# What each strategy passes to run_agent. Everything else is the same code.
STRATEGIES = {
    "single_shot": {"single_shot": True, "system_prompt": SINGLE_SHOT_PROMPT},
    "grep_only": {
        "system_prompt": GREP_ONLY_PROMPT,
        "tool_names": ["grep", "read_file"],
    },
    "full": {"system_prompt": agent.SYSTEM_PROMPT},  # exactly what the app runs
}
ATTEMPTS = 3
WAIT = 60  # seconds; the free tier's limits are per minute

# The app's client waits and retries by itself when rate-limited, which would count as
# answering time. Here a failed call fails the run, and ask() starts it again.
agent.client = agent.client.with_options(max_retries=0)
TEMPORARY = (
    openai.RateLimitError,
    openai.APIConnectionError,  # includes timeouts
    openai.InternalServerError,
    APIError,  # the embedding API
)


async def run(snapshot_id: UUID, question: str, options: dict) -> dict:
    """One question with one strategy: the answer, how it got there and its cost."""
    steps = []
    started = time.perf_counter()
    async for event in agent.run_agent(snapshot_id, question, **options):
        match event:
            case agent.ToolCall(name, arguments):
                steps.append({"tool": name, "arguments": arguments})
            case agent.Answer() as answer:
                seconds = time.perf_counter() - started
    return {
        "answer": answer.text,
        "citations": {label: asdict(s) for label, s in answer.citations.items()},
        "unknown_citations": answer.unknown_citations,
        "steps": steps,
        "stopped_by": answer.stopped_by,
        "seconds": round(seconds, 2),
        "input_tokens": answer.input_tokens,
        "total_tokens": answer.total_tokens,
    }


async def ask(snapshot_id: UUID, question: str, options: dict) -> dict:
    """run(), started again from zero after a temporary failure, so the saved time and
    tokens are those of one clean run."""
    for attempt in range(1, ATTEMPTS + 1):
        try:
            return await run(snapshot_id, question, options)
        except TEMPORARY as e:
            print(f"  attempt {attempt} failed: {type(e).__name__}: {str(e)[:300]}")
            if attempt == ATTEMPTS:
                sys.exit("Stopped. Run the same command later to continue.")
            await asyncio.sleep(WAIT)


def load(out: Path, config: dict) -> list[dict]:
    """The runs already saved in this file; a new file gets its first line, the config.
    Refuses to continue a file made with other settings: the runs must be comparable."""
    if not out.exists():
        out.parent.mkdir(exist_ok=True)
        started = {"started_at": datetime.now(UTC).isoformat()}
        out.write_text(json.dumps({**config, **started}) + "\n")
        return []
    saved, *rows = map(json.loads, out.read_text().splitlines())
    changed = [key for key in config if saved.get(key) != config[key]]
    if changed:
        sys.exit(f"{out.name} was made with other settings: {', '.join(changed)}")
    return rows


async def main(dataset_name: str, run_name: str) -> None:
    dataset = json.loads((EVAL_DIR / f"datasets/{dataset_name}.json").read_text())
    snapshot_id = await retrieval.current_snapshot_id(dataset["repo"])
    async with SessionLocal() as session:
        sha = await session.scalar(
            select(RepoSnapshot.commit_sha).where(RepoSnapshot.id == snapshot_id)
        )
    # The reference answers describe this commit only
    if sha is None or not sha.startswith(dataset["commit_sha"]):
        sys.exit(f"{dataset['repo']} must be indexed at {dataset['commit_sha']}")

    config = {
        "dataset": dataset_name,
        "commit_sha": sha,
        "llm_model": settings.llm_model,
        "embedding_model": embedding.MODEL_KEY,
        "candidates": retrieval.CANDIDATES,
        "rrf_k": retrieval.RRF_K,
        "max_steps": agent.MAX_STEPS,
        "token_budget": agent.TOKEN_BUDGET,
        "strategies": STRATEGIES,
    }
    out = EVAL_DIR / f"results/answers-{run_name}.jsonl"
    rows = load(out, config)
    done = {(row["id"], row["strategy"]) for row in rows}

    # All strategies on one question before the next one, so a slow hour at the LLM
    # provider hits all of them alike
    todo = [
        (q, strategy)
        for q in dataset["questions"]
        for strategy in STRATEGIES
        if (q["id"], strategy) not in done
    ]
    print(f"{len(done)} runs saved, {len(todo)} to go")
    for q, strategy in todo:
        result = await ask(snapshot_id, q["question"], STRATEGIES[strategy])
        row = {"id": q["id"], "type": q["type"], "strategy": strategy, **result}
        with out.open("a") as file:  # saved at once: a crash loses one run at most
            file.write(json.dumps(row) + "\n")
        rows.append(row)
        print(
            f"{q['id']} {strategy:11} {row['seconds']:6.1f}s "
            f"{row['total_tokens']:7} tokens  {len(row['steps'])} tool calls  "
            f"{row['stopped_by']}",
            flush=True,
        )

    print(f"\naverages ({out.name})")
    for strategy in STRATEGIES:
        mine = [row for row in rows if row["strategy"] == strategy]
        seconds = sum(row["seconds"] for row in mine) / len(mine)
        tokens = sum(row["total_tokens"] for row in mine) / len(mine)
        calls = sum(len(row["steps"]) for row in mine) / len(mine)
        print(
            f"  {strategy:11} {seconds:5.1f}s  {tokens:7.0f} tokens  "
            f"{calls:.1f} tool calls  ({len(mine)} questions)"
        )
    await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1], sys.argv[2]))
