import asyncio
import logging
import sys
from dataclasses import dataclass
from uuid import UUID

import httpx
from pgvector.sqlalchemy import Vector
from sqlalchemy import ARRAY, Text, cast, func, literal_column, select, text
from sqlalchemy.ext.asyncio import AsyncSession

import chunking
import embedding
from config import settings
from db import SessionLocal, engine
from models import Chunk, ChunkEmbedding, Repository

# Hybrid search over one snapshot's chunks: keyword search and vector search each
# find their best candidates, and a reranker sorts everything either side found.
# Without the reranker (no key, or Voyage failed), Reciprocal Rank Fusion merges the
# two rankings instead. Without the question's vector (Gemini's quota is used up),
# keyword search works alone. The search_code tool (and single-shot RAG) call search().

logger = logging.getLogger(__name__)

# Candidates each side ranks before fusion
CANDIDATES = 20
# RRF's k (Cormack et al. 2009): damps the gap between rank 1 and rank 2, so one
# side's top hit can't drown out a chunk both sides agree on
RRF_K = 60
# How much a keyword rank counts next to a vector rank in the fusion: 1 = the same,
# 0.5 = half as much
KEYWORD_WEIGHT = 1
# Voyage's cross-encoder: eval/README.md experiments 4 and 5
RERANK_MODEL = "rerank-3"
# Seconds; it usually answers in under one (slowest seen: 1.7). Past this, the
# search falls back to RRF instead of making the user wait.
RERANK_TIMEOUT = 5


@dataclass
class Result:
    path: str
    start_line: int
    end_line: int
    symbol: str | None
    content: str
    score: float
    # Position in each side's ranking (1 = best), None when that side missed it
    vector_rank: int | None
    keyword_rank: int | None


async def keyword_search(
    session: AsyncSession, snapshot_id: UUID, query: str
) -> list[UUID]:
    """Ids of the chunks sharing the most query words, best first."""
    # The same splitting as at index time, so "getUser" in a question finds
    # get_user in the code. Only letters and digits remain: safe in a tsquery.
    words = chunking.split_identifiers(query).split()
    if not words:  # only punctuation: nothing to look up
        return []
    # Drop common English words ("what", "does", "the"): they match almost every chunk
    # and drown the words that matter. ts_lexize returns an empty array for the words
    # on Postgres's own stop list. They stay in the index: only the query skips them.
    word = func.unnest(cast(words, ARRAY(Text))).column_valued("word")
    stems = func.ts_lexize(literal_column("'english_stem'"), word)
    # OR: a chunk matches with any word, and ts_rank puts chunks with more of them
    # first. Only common words: the list is NULL, which matches nothing.
    terms = (
        select(func.string_agg(word, " | "))
        .where(stems != literal_column("'{}'"))
        .scalar_subquery()
    )
    q = func.to_tsquery(literal_column("'simple'"), terms)
    rows = await session.scalars(
        select(Chunk.id)
        .where(Chunk.snapshot_id == snapshot_id, Chunk.search_tsv.bool_op("@@")(q))
        .order_by(func.ts_rank(Chunk.search_tsv, q).desc())
        .limit(CANDIDATES)
    )
    return list(rows)


async def vector_search(
    session: AsyncSession, snapshot_id: UUID, query_vector: list[float]
) -> list[UUID]:
    """Ids of the chunks whose meaning is closest to the query, best first."""
    # Exactly the HNSW index's expression and WHERE (models.py), or Postgres
    # compares the query with every vector instead. The model is written into the
    # SQL, not sent as a parameter: a partial index is only used when Postgres can
    # see the value at planning time. (Our constant, never user input.)
    vector = cast(ChunkEmbedding.embedding, Vector(embedding.DIMENSIONS))
    distance = vector.cosine_distance(query_vector)
    model = literal_column(f"'{embedding.MODEL_KEY}'")

    # The index finds the nearest vectors of every repo; the snapshot filter runs
    # after. Iterative scan keeps walking the graph until CANDIDATES rows pass the
    # filter, instead of stopping at ~40 and returning too few. relaxed_order may
    # return them slightly out of order, so they are re-sorted below. LOCAL: only
    # for this transaction.
    await session.execute(text("SET LOCAL hnsw.iterative_scan = relaxed_order"))
    rows = await session.execute(
        select(Chunk.id, distance.label("distance"))
        .join(ChunkEmbedding, ChunkEmbedding.content_hash == Chunk.content_hash)
        .where(ChunkEmbedding.model == model, Chunk.snapshot_id == snapshot_id)
        .order_by(distance)
        .limit(CANDIDATES)
    )
    return [row.id for row in sorted(rows, key=lambda row: row.distance)]


def rrf(vector_ids: list[UUID], keyword_ids: list[UUID]) -> dict[UUID, float]:
    """Weighted Reciprocal Rank Fusion: each ranking gives every chunk in it
    weight / (RRF_K + rank), rank 1 being its best; a chunk's score is the sum over
    both rankings. Ranks, not raw scores: cosine distance and ts_rank are on
    different scales and can't be added."""
    scores = {}
    for weight, ranking in [(1, vector_ids), (KEYWORD_WEIGHT, keyword_ids)]:
        for rank, id in enumerate(ranking, start=1):
            scores[id] = scores.get(id, 0) + weight / (RRF_K + rank)
    return scores


async def rerank(query: str, documents: list[str]) -> list[float]:
    """Voyage's relevance score for each document, in the documents' order. A
    cross-encoder reads the question and one document together, where the embedding
    model never sees the two side by side. One try, no retries: search() has a
    fallback, and the user is waiting."""
    # One limit for the whole call. httpx's own timeout starts again at every step
    # (connect, each wait for data), so a slow reply could take far longer.
    async with (
        asyncio.timeout(RERANK_TIMEOUT),
        httpx.AsyncClient(timeout=None) as client,
    ):
        response = await client.post(
            "https://api.voyageai.com/v1/rerank",
            headers={"Authorization": f"Bearer {settings.voyage_api_key}"},
            json={"model": RERANK_MODEL, "query": query, "documents": documents},
        )
    response.raise_for_status()
    # Voyage returns them best first, each with its position in our list
    scores = [0.0] * len(documents)
    for result in response.json()["data"]:
        scores[result["index"]] = result["relevance_score"]
    return scores


async def search(snapshot_id: UUID, query: str, k: int = 8) -> list[Result]:
    """The k best chunks of one snapshot for a question, best first."""
    try:
        query_vector = await embedding.embed_query(query)
    except Exception:
        # Usually the free tier's quota, which indexing shares: 1,000 texts a day.
        # Keyword search runs in Postgres and needs no quota.
        logger.exception("Embedding the query failed, using keyword search only")
        query_vector = None
    async with SessionLocal() as session:
        # All queries below see the database as it was at the first one. A paused job
        # that continues replaces the chunks of a snapshot that chat already searches:
        # without this, the ids found here could be gone when we load them.
        await session.connection(
            execution_options={"isolation_level": "REPEATABLE READ"}
        )
        keyword_ids = await keyword_search(session, snapshot_id, query)
        vector_ids = []
        if query_vector is not None:
            vector_ids = await vector_search(session, snapshot_id, query_vector)
        # Every chunk either side found (up to 2 x CANDIDATES), RRF scored
        scores = rrf(vector_ids, keyword_ids)
        chunks = await session.scalars(select(Chunk).where(Chunk.id.in_(scores)))
        by_id = {chunk.id: chunk for chunk in chunks}

    if settings.voyage_api_key and scores:  # keyword search alone can find nothing
        # All of them, not only RRF's best: a chunk fusion ranked low gets a second
        # chance. The same text the embedding saw: path, symbol, code.
        found = list(scores)
        texts = [chunking.embed_text(by_id[id].path, by_id[id]) for id in found]
        try:
            scores = dict(zip(found, await rerank(query, texts)))
        except Exception:
            # Anything: timeout, network, error status, unreadable reply. Reranking
            # only improves the order, so it must never fail the search.
            logger.exception("Reranker failed, using RRF order")
    top = sorted(scores, key=scores.get, reverse=True)[:k]

    vector_rank = {id: rank for rank, id in enumerate(vector_ids, start=1)}
    keyword_rank = {id: rank for rank, id in enumerate(keyword_ids, start=1)}
    return [
        Result(
            path=by_id[id].path,
            start_line=by_id[id].start_line,
            end_line=by_id[id].end_line,
            symbol=by_id[id].symbol,
            content=by_id[id].content,
            score=scores[id],
            vector_rank=vector_rank.get(id),
            keyword_rank=keyword_rank.get(id),
        )
        for id in top
    ]


async def current_snapshot_id(repo: str) -> UUID | None:
    """The snapshot searches use for "owner/name", or None if not indexed yet."""
    owner, name = repo.split("/")
    async with SessionLocal() as session:
        return await session.scalar(
            select(Repository.current_snapshot_id).where(
                Repository.owner == owner, Repository.name == name
            )
        )


async def main(repo: str, query: str) -> None:
    snapshot_id = await current_snapshot_id(repo)
    if snapshot_id is None:
        sys.exit(f"{repo}: not indexed yet")
    for r in await search(snapshot_id, query):
        print(
            f"{r.score:.4f}  vector #{r.vector_rank}  keyword #{r.keyword_rank}  "
            f"{r.path}:{r.start_line}-{r.end_line}  {r.symbol or ''}"
        )
    await engine.dispose()  # close pooled connections before the loop ends


if __name__ == "__main__":
    # Self-check for the fusion: a chunk both sides rank beats one side's top hit
    scores = rrf(["a", "b"], ["c", "b"])
    assert max(scores, key=scores.get) == "b"
    assert scores["a"] == 1 / (RRF_K + 1)
    assert scores["c"] == KEYWORD_WEIGHT / (RRF_K + 1)

    # Search, calls the real API and DB:
    # python retrieval.py pallets/markupsafe "escape html"
    if len(sys.argv) == 3:
        asyncio.run(main(sys.argv[1], sys.argv[2]))
