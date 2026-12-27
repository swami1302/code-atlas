import logging
from uuid import UUID

from bullmq import Queue
from sqlalchemy import update
from sqlalchemy.sql.dml import ReturningUpdate

from config import settings
from db import SessionLocal
from models import IndexJob

logger = logging.getLogger(__name__)

# Queue name; the worker listens on the same one (Worker(INDEX_QUEUE, ...))
INDEX_QUEUE = "indexing"

# One shared queue client, like the Redis client in main.py
queue = Queue(INDEX_QUEUE, {"connection": settings.redis_url})


class JobCancelled(Exception):
    """A user cancelled the job or deleted its repo: the worker stops working on it."""


def update_job(snapshot_id: UUID, **values) -> ReturningUpdate[tuple[UUID]]:
    """Every change the worker makes to a job. It never touches a cancelled one, so the
    worker can't overwrite a cancel. Returns the job's id, or nothing when the job is
    cancelled or its repo deleted. Check and change are one statement: a cancel can't
    slip in between."""
    return (
        update(IndexJob)
        .where(IndexJob.snapshot_id == snapshot_id, IndexJob.state != "cancelled")
        .values(**values)
        .returning(IndexJob.id)
    )


async def mark_processing(snapshot_id: UUID, **values) -> None:
    """The worker is on this job. Raises JobCancelled when it should stop instead."""
    async with SessionLocal() as session:
        found = await session.scalar(
            update_job(snapshot_id, state="processing", **values)
        )
        await session.commit()
    if found is None:
        raise JobCancelled


async def dequeue_index(snapshot_id: UUID) -> None:
    """Take a cancelled or deleted snapshot's job out of the queue. Call it after the
    commit. It may fail: a job that is still there stops by itself (mark_processing)."""
    try:
        job = await queue.getJob(f"snapshot:{snapshot_id}")
        if job is not None:
            await job.remove()
    # Redis is down, or the job is running: BullMQ raises a plain Exception for that
    except Exception as e:  # noqa: BLE001
        logger.info("Snapshot %s stays in the queue: %s", snapshot_id, e)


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
