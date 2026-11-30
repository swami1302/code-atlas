from google import genai
from google.genai import types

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


async def embed(texts: list[str]) -> list[list[float]]:
    """One vector per text, in the same order, embedded exactly as given (callers
    add the task prefix). One API request: pass at most BATCH_SIZE texts."""
    response = await client.aio.models.embed_content(
        model=MODEL,
        # Each text in its own Content: a plain list of strings is read as one
        # multi-part input and comes back as a single combined vector
        contents=[types.Content(parts=[types.Part(text=text)]) for text in texts],
        config=types.EmbedContentConfig(output_dimensionality=DIMENSIONS),
    )
    return [embedding.values for embedding in response.embeddings]


# gemini-embedding-2 has no task_type setting. Instead Google's docs give text
# prefixes that say which side of a search a text is on; a document and a query
# only line up when both use the pair for the same task (here: code retrieval).


async def embed_documents(texts: list[str]) -> list[list[float]]:
    """Chunks, the documents to be found. At most BATCH_SIZE texts."""
    return await embed([f"title: none | text: {text}" for text in texts])


async def embed_query(query: str) -> list[float]:
    """A search query, embedded at search time and never stored."""
    (vector,) = await embed([f"task: code retrieval | query: {query}"])
    return vector


if __name__ == "__main__":
    # Self-check, calls the real API: python embedding.py
    import asyncio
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
