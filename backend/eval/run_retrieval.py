import asyncio
import json
import sys
from datetime import UTC, datetime
from pathlib import Path

from sqlalchemy import select

import embedding
import retrieval
from db import SessionLocal, engine
from models import Chunk, RepoSnapshot

# Scores the search alone (no agent, no chat LLM): does it find the labelled code, and
# how high does it rank it? Runs every answerable question through vector search,
# keyword search and the two fused (hybrid), with the same functions search_code uses.
#
#   docker compose exec backend python -m eval.run_retrieval workflow_automation "what changed"
#
# A number at the end tries another keyword weight in the fusion, for this run only:
#
#   ... -m eval.run_retrieval workflow_automation "half weight" 0.5

EVAL_DIR = Path(__file__).parent
KS = [5, 10, 20]


def overlaps(chunk: dict, evidence: dict) -> bool:
    return (
        chunk["path"] == evidence["path"]
        and chunk["start_line"] <= evidence["end_line"]
        and chunk["end_line"] >= evidence["start_line"]
    )


def score(ranked: list[dict], evidence: list[dict]) -> dict[str, float]:
    """One question's metrics, for chunks in ranked order, best first.
    recall@k: the share of the labelled pieces of code that the top k chunks touch.
    mrr: 1 / rank of the first correct chunk (1 = first, 0.5 = second, 0 = missed)."""
    scores = {
        f"recall@{k}": sum(any(overlaps(c, e) for c in ranked[:k]) for e in evidence)
        / len(evidence)
        for k in KS
    }
    first = next(
        (
            rank
            for rank, chunk in enumerate(ranked, start=1)
            if any(overlaps(chunk, e) for e in evidence)
        ),
        None,
    )
    scores["mrr"] = 1 / first if first else 0.0
    return scores


def average(rows: list[dict[str, float]]) -> dict[str, float]:
    return {name: sum(row[name] for row in rows) / len(rows) for name in rows[0]}


async def rank(snapshot_id, question: str) -> dict[str, list[dict]]:
    """The top chunks of each search method for one question."""
    query_vector = await embedding.embed_query(question)
    async with SessionLocal() as session:
        keyword = await retrieval.keyword_search(session, snapshot_id, question)
        vector = await retrieval.vector_search(session, snapshot_id, query_vector)
        fused = retrieval.rrf(vector, keyword)  # same order as retrieval.search
        hybrid = sorted(fused, key=fused.get, reverse=True)[: max(KS)]
        rows = await session.scalars(select(Chunk).where(Chunk.id.in_(fused)))
        chunks = {
            c.id: {"path": c.path, "start_line": c.start_line, "end_line": c.end_line}
            for c in rows
        }
    methods = {"vector": vector, "keyword": keyword, "hybrid": hybrid}
    return {name: [chunks[id] for id in ids] for name, ids in methods.items()}


async def main(dataset_name: str, note: str) -> None:
    dataset = json.loads((EVAL_DIR / f"datasets/{dataset_name}.json").read_text())
    snapshot_id = await retrieval.current_snapshot_id(dataset["repo"])
    async with SessionLocal() as session:
        sha = await session.scalar(
            select(RepoSnapshot.commit_sha).where(RepoSnapshot.id == snapshot_id)
        )
    # The labels are line numbers: on any other commit they point at the wrong code
    if sha is None or not sha.startswith(dataset["commit_sha"]):
        sys.exit(f"{dataset['repo']} must be indexed at {dataset['commit_sha']}")

    # Unanswerable questions have no correct chunk: they only test the agent
    questions = [q for q in dataset["questions"] if q["evidence"]]
    results = []
    for q in questions:
        ranked = await rank(snapshot_id, q["question"])
        scores = {name: score(chunks, q["evidence"]) for name, chunks in ranked.items()}
        results.append(
            {"id": q["id"], "type": q["type"], "scores": scores, "ranked": ranked}
        )

    summary = {}
    for group in ["all", "single", "multi"]:
        rows = [r for r in results if group in ("all", r["type"])]
        summary[group] = {
            name: average([r["scores"][name] for r in rows])
            for name in ["vector", "keyword", "hybrid"]
        }
        print(f"\n{group} ({len(rows)} questions)")
        for name, metrics in summary[group].items():
            print(f"  {name:8}", *(f"{m} {v:.2f}  " for m, v in metrics.items()))

    now = datetime.now(UTC)
    out = EVAL_DIR / f"results/retrieval-{now:%Y%m%d-%H%M%S}.json"
    out.parent.mkdir(exist_ok=True)
    config = {
        "note": note,
        "dataset": dataset_name,
        "commit_sha": sha,
        "embedding_model": embedding.MODEL_KEY,
        "candidates": retrieval.CANDIDATES,
        "rrf_k": retrieval.RRF_K,
        "keyword_weight": retrieval.KEYWORD_WEIGHT,
        "ran_at": now.isoformat(),
    }
    out.write_text(
        json.dumps(
            {"config": config, "summary": summary, "questions": results}, indent=1
        )
    )
    print(f"\nsaved {out}")
    await engine.dispose()


if __name__ == "__main__":
    # Self-check: two labelled pieces, found at ranks 2 and 6
    a, b, miss = (
        {"path": p, "start_line": s, "end_line": e}
        for p, s, e in [("a", 1, 9), ("b", 20, 30), ("a", 10, 12)]
    )
    labels = [{**a, "start_line": 9}, {**b, "end_line": 20}]
    check = score([miss, a, miss, miss, miss, b], labels)
    assert check == {"recall@5": 0.5, "recall@10": 1, "recall@20": 1, "mrr": 0.5}

    if len(sys.argv) > 3:
        retrieval.KEYWORD_WEIGHT = float(sys.argv[3])
    asyncio.run(main(sys.argv[1], sys.argv[2]))
