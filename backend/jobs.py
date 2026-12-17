from uuid import UUID

from bullmq import Queue

from config import settings

# Queue name; the worker listens on the same one (Worker(INDEX_QUEUE, ...))
INDEX_QUEUE = "indexing"

# One shared queue client, like the Redis client in main.py
queue = Queue(INDEX_QUEUE, {"connection": settings.redis_url})


async def enqueue_index(snapshot_id: UUID) -> None:
    """Hand a snapshot to the worker. Safe to call again for the same snapshot:
    BullMQ ignores a jobId that is already waiting, retrying or running."""
    job_id = f"snapshot:{snapshot_id}"
    # A failed job stays in Redis (removeOnFail below), and BullMQ would ignore the
    # retry as a duplicate jobId: remove the old one first
    if await queue.getJobState(job_id) == "failed":
        await (await queue.getJob(job_id)).remove()
    await queue.add(
        "index",
        {"snapshot_id": str(snapshot_id)},
        {
            "jobId": job_id,
            "attempts": 3,
            # Retries wait 5s, then 10s
            "backoff": {"type": "exponential", "delay": 5000},
            # Postgres index_jobs keeps the state. Completed jobs are dropped; the
            # last 5000 failed ones stay, with their reason, for inspection
            "removeOnComplete": True,
            "removeOnFail": 5000,
        },
    )
