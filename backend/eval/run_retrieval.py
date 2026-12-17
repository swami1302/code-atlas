import asyncio
import json
import statistics
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import httpx
from sqlalchemy import select

import chunking
import embedding
import retrieval
from config import settings
from db import SessionLocal, engine
from models import Chunk, RepoSnapshot

# Scores the search alone (no agent, no chat LLM): does it find the labelled code, and
# how high does it rank it? Runs every answerable question through vector search,
# keyword search and the two fused (hybrid), with the same functions search_code uses.
# With a VOYAGE_API_KEY, also has a reranker sort what the two searches found.
#
#   docker compose exec backend python -m eval.run_retrieval workflow_automation "what changed"
#
# A number at the end tries another keyword weight in the fusion, for this run only:
#
#   ... -m eval.run_retrieval workflow_automation "half weight" 0.5

EVAL_DIR = Path(__file__).parent
KS = [5, 8, 10, 20]  # 8 is what search_code gives the LLM
RERANK_MODEL = "rerank-3"
RERANK_CHARS = 24_000  # per request, roughly 8,000 tokens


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


async def rerank(query: str, documents: list[str]) -> tuple[list[int], float]:
    """Positions of the documents, best first, and the seconds the slowest request
    took. The model is a cross-encoder: it reads the query together with each document,
    where the embedding model never sees the two side by side."""
    # Each document is scored on its own, so several small requests give the same
    # scores as one big one. Small, because of the limit below.
    batches = [[]]
    for i, document in enumerate(documents):
        size = sum(len(documents[j]) for j in batches[-1])
        if batches[-1] and size + len(document) > RERANK_CHARS:
            batches.append([])
        batches[-1].append(i)
    scores = {}
    slowest = 0.0
    for batch in batches:
        results, seconds = await voyage(query, [documents[i] for i in batch])
        scores |= {batch[r["index"]]: r["relevance_score"] for r in results}
        slowest = max(slowest, seconds)
    return sorted(scores, key=scores.get, reverse=True), slowest


async def voyage(query: str, documents: list[str]) -> tuple[list[dict], float]:
    """One request to Voyage: a score per document, and the seconds it took."""
    async with httpx.AsyncClient(timeout=30) as client:
        for _ in range(5):
            start = time.perf_counter()
            try:
                response = await client.post(
                    "https://api.voyageai.com/v1/rerank",
                    headers={"Authorization": f"Bearer {settings.voyage_api_key}"},
                    json={
                        "model": RERANK_MODEL,
                        "query": query,
                        "documents": documents,
                    },
                )
            except httpx.TransportError as e:
                error = e
            else:
                seconds = time.perf_counter() - start
                # Without a payment method: 10,000 tokens a minute, so one request a
                # minute. Not part of the measured time.
                await asyncio.sleep(60)
                if response.status_code != 429 and response.status_code < 500:
                    response.raise_for_status()
                    return response.json()["data"], seconds
                error = RuntimeError(f"{response.status_code} {response.text}")
            print("retrying:", str(error)[:200], flush=True)
    raise error


async def rank(
    snapshot_id, question: str
) -> tuple[dict[str, list[dict]], float | None]:
    """The top chunks of each search method for one question, and the seconds the
    reranker took (None without a key)."""
    query_vector = await embedding.embed_query(question)
    async with SessionLocal() as session:
        keyword = await retrieval.keyword_search(session, snapshot_id, question)
        vector = await retrieval.vector_search(session, snapshot_id, query_vector)
        fused = retrieval.rrf(vector, keyword)  # same order as retrieval.search
        hybrid = sorted(fused, key=fused.get, reverse=True)[: max(KS)]
        rows = await session.scalars(select(Chunk).where(Chunk.id.in_(fused)))
        by_id = {c.id: c for c in rows}
    methods = {"vector": vector, "keyword": keyword, "hybrid": hybrid}
    seconds = None
    if settings.voyage_api_key:
        # Everything either search found, not only hybrid's best: a chunk fusion
        # ranked low gets a second chance. Same text as the embedding: path, symbol,
        # code.
        found = list(fused)
        texts = [chunking.embed_text(by_id[id].path, by_id[id]) for id in found]
        order, seconds = await rerank(question, texts)
        methods["reranked"] = [found[i] for i in order][: max(KS)]
    chunks = {
        id: {"path": c.path, "start_line": c.start_line, "end_line": c.end_line}
        for id, c in by_id.items()
    }
    ranked = {name: [chunks[id] for id in ids] for name, ids in methods.items()}
    return ranked, seconds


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
        ranked, seconds = await rank(snapshot_id, q["question"])
        print(q["id"], flush=True)
        scores = {name: score(chunks, q["evidence"]) for name, chunks in ranked.items()}
        results.append(
            {
                "id": q["id"],
                "type": q["type"],
                "scores": scores,
                "rerank_seconds": seconds,
                "ranked": ranked,
            }
        )

    summary = {}
    for group in ["all", "single", "multi"]:
        rows = [r for r in results if group in ("all", r["type"])]
        summary[group] = {
            name: average([r["scores"][name] for r in rows])
            for name in results[0]["scores"]
        }
        print(f"\n{group} ({len(rows)} questions)")
        for name, metrics in summary[group].items():
            print(f"  {name:8}", *(f"{m} {v:.2f}  " for m, v in metrics.items()))

    times = [r["rerank_seconds"] for r in results if r["rerank_seconds"] is not None]
    if times:
        summary["rerank_seconds"] = {
            "median": statistics.median(times),
            "max": max(times),
        }
        print("\nrerank seconds", summary["rerank_seconds"])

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
        "rerank_model": RERANK_MODEL if times else None,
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
    assert check == {
        "recall@5": 0.5,
        "recall@8": 1,
        "recall@10": 1,
        "recall@20": 1,
        "mrr": 0.5,
    }

    if len(sys.argv) > 3:
        retrieval.KEYWORD_WEIGHT = float(sys.argv[3])
    asyncio.run(main(sys.argv[1], sys.argv[2]))
