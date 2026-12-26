import asyncio
import re

from google import genai
from google.genai import types
from google.genai.errors import APIError

from config import settings

# Turns text into vectors with Google's Gemini embedding API. The only module that
# talks to the embedding provider, so a local model can sit beside it later.

MODEL = "gemini-embedding-2"
# Any size from 128 to 3072 works; the first numbers carry the most meaning
DIMENSIONS = 1536
# Stored in chunk_embeddings.model: a new model or size gets its own rows
MODEL_KEY = f"{MODEL}:{DIMENSIONS}"
# Texts per API request
BATCH_SIZE = 100

# The SDK's own retry: 5 attempts with exponential backoff and jitter on 408, 429,
# 5xx and network errors. Waits start at 10s (default 1s) so they span the free
# tier's per-minute quota (100 texts/min, each text counts): ~10, 20, 40, 60s.
client = genai.Client(
    api_key=settings.gemini_api_key,
    http_options=types.HttpOptions(
        retry_options=types.HttpRetryOptions(initial_delay=10, max_delay=60)
    ),
)
# Not for a search query: the user is waiting, and retrieval.search() has a fallback
NO_RETRY = types.HttpOptions(retry_options=types.HttpRetryOptions(attempts=1))
QUERY_TIMEOUT = 5  # seconds
# Wait at least this long for a new daily quota, also when Google doesn't say how long
MIN_QUOTA_WAIT = 3600  # seconds


class DailyQuotaError(Exception):
    """The free tier's daily quota (1,000 texts) is used up. Trying again only helps
    after `wait` seconds, when it starts again."""

    def __init__(self, wait: int) -> None:
        super().__init__("Daily embedding quota used up")
        self.wait = wait


async def embed(
    texts: list[str], http_options: types.HttpOptions | None = None
) -> list[list[float]]:
    """One vector per text, in the same order, embedded exactly as given (callers
    add the task prefix). One API request: pass at most BATCH_SIZE texts."""
    response = await client.aio.models.embed_content(
        model=MODEL,
        # Each text in its own Content: a plain list of strings is read as one
        # multi-part input and comes back as a single combined vector
        contents=[types.Content(parts=[types.Part(text=text)]) for text in texts],
        config=types.EmbedContentConfig(
            output_dimensionality=DIMENSIONS, http_options=http_options
        ),
    )
    return [embedding.values for embedding in response.embeddings]


# gemini-embedding-2 has no task_type setting. Instead Google's docs give text
# prefixes that say which side of a search a text is on; a document and a query
# only line up when both use the pair for the same task (here: code retrieval).


async def embed_documents(texts: list[str]) -> list[list[float]]:
    """Chunks, the documents to be found. At most BATCH_SIZE texts. Raises
    DailyQuotaError when there is no quota left today."""
    try:
        return await embed([f"title: none | text: {text}" for text in texts])
    except APIError as e:
        # The per-minute and the daily quota are both a 429; only the details differ:
        # 'quotaId': 'EmbedContentRequestsPerDay...' and 'retryDelay': '69291s'
        if e.code != 429 or "PerDay" not in str(e):
            raise
        delay = re.search(r"retryDelay\W+(\d+)", str(e))
        wait = max(int(delay[1]) if delay else 0, MIN_QUOTA_WAIT)
        raise DailyQuotaError(wait) from e


async def embed_query(query: str) -> list[float]:
    """A search query, embedded at search time and never stored. One try: raises when
    the quota is used up or Google doesn't answer in time."""
    async with asyncio.timeout(QUERY_TIMEOUT):
        (vector,) = await embed([f"task: code retrieval | query: {query}"], NO_RETRY)
    return vector


if __name__ == "__main__":
    # Self-check, calls the real API: python embedding.py
    import math

    def cosine(a: list[float], b: list[float]) -> float:
        return sum(x * y for x, y in zip(a, b)) / (math.hypot(*a) * math.hypot(*b))

    async def check() -> None:
        docs = await embed_documents(["def add(a, b): return a + b", "# Hi"])
        # Two inputs, two vectors (not one combined)
        assert len(docs) == 2 and all(len(v) == DIMENSIONS for v in docs)
        query = await embed_query("function that sums two numbers")
        assert len(query) == DIMENSIONS
        # The prefixes pair up: the query lands nearer the code that answers it
        assert cosine(query, docs[0]) > cosine(query, docs[1])

    asyncio.run(check())
    print("embedding: ok")
