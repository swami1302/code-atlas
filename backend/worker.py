import asyncio
import logging
import signal
from collections.abc import Coroutine
from datetime import UTC, datetime, timedelta
from uuid import UUID

from bullmq import Job, Worker
from bullmq.custom_errors import DelayedError
from sqlalchemy import ColumnElement, Update, or_, select, update

from config import settings
from db import SessionLocal
from embedding import DailyQuotaError
from indexing import index_snapshot
from jobs import (
    INDEX_QUEUE,
    JobCancelled,
    enqueue_index,
    mark_processing,
    update_job,
)
from log import setup_logging
from models import IndexJob, Repository, RepoSnapshot

setup_logging("worker")
logger = logging.getLogger(__name__)


def switch_chat(snapshot_id: UUID, when: ColumnElement[bool]) -> Update:
    """Make this snapshot the one chat searches, if its repo passes `when`."""
    # UPDATE repositories ... FROM repo_snapshots: the repo this snapshot is of
    return (
        update(Repository)
        .where(Repository.id == RepoSnapshot.repository_id)
        .where(RepoSnapshot.id == snapshot_id, when)
        .values(current_snapshot_id=snapshot_id)
    )


async def complete(snapshot_id: UUID) -> None:
    """Mark the job completed and make this snapshot the one chat searches, in one
    transaction: both change together or neither does. The repo switches from its
    old snapshot to the new one in a single UPDATE. Raises JobCancelled when the user
    cancelled during the last batch."""
    # Never back to an older one: after a pause, an old commit can finish after a newer
    # one. uuidv7 ids sort by time, so a smaller id is an older snapshot.
    current = Repository.current_snapshot_id
    newer = or_(current.is_(None), current < snapshot_id)
    async with SessionLocal() as session:
        # The repo's row before the job's, like main.py's routes: two transactions that
        # lock the same rows in a different order can block each other. Raising before
        # the commit undoes the switch.
        await session.execute(switch_chat(snapshot_id, newer))
        done = update_job(snapshot_id, state="completed", error=None)
        if await session.scalar(done) is None:
            raise JobCancelled
        await session.commit()


# Seconds one attempt may take. A normal one takes minutes, even on the free
# embedding tier; River and Oban use one hour to call a job stuck
ATTEMPT_TIMEOUT = 3600

# Tasks from start_task, kept so they aren't garbage-collected mid-run
pending: set[asyncio.Task] = set()


async def record_failure(job: Job, error: Exception) -> None:
    """Write a failed attempt to Postgres. Runs for every failure BullMQ reports:
    errors raised in process(), and jobs failed for stalling too often (a worker
    that stopped renewing the lock), which never reach process()."""
    snapshot_id = UUID(job.data["snapshot_id"])
    # BullMQ has already moved the job: to "failed" when no retries are left, to
    # "delayed" when it will retry. Until the last failure the row stays processing.
    final = await job.getState() == "failed"
    # A timeout has no message of its own: "TimeoutError", not "TimeoutError: "
    message = f"{type(error).__name__}: {error}".removesuffix(": ")
    state = "failed" if final else "processing"
    async with SessionLocal() as session:
        # Changes nothing if the user cancelled meanwhile. If BullMQ still retries the
        # job, process() stops it at the start.
        await session.execute(update_job(snapshot_id, state=state, error=message))
        await session.commit()
    logger.error(
        "Snapshot %s %s: %s", snapshot_id, "failed" if final else "will retry", message
    )


async def requeue_if_resumed(job: Job) -> None:
    """A user can resume a cancelled job while the worker is still stopping it. BullMQ
    ignored the new job then, because the old one had the same id. The old one is gone
    now, so add it again."""
    snapshot_id = UUID(job.data["snapshot_id"])
    async with SessionLocal() as session:
        state = await session.scalar(
            select(IndexJob.state).where(IndexJob.snapshot_id == snapshot_id)
        )
    if state == "queued":
        await enqueue_index(snapshot_id)


def start_task(work: Coroutine) -> None:
    # BullMQ calls listeners without awaiting them: run the database work as a task
    task = asyncio.create_task(work)
    pending.add(task)
    task.add_done_callback(pending.discard)


async def pause(job: Job, token: str, snapshot_id: UUID, wait: int) -> None:
    """Put the running job back in the queue, to continue in `wait` seconds. Its
    embeddings so far are saved, so the next run only does the rest. Not a failure:
    it uses up no attempt, in Postgres (- 1 undoes the + 1 in process) or in BullMQ.

    A new repo's chat opens now instead of days later: its chunks are saved, so keyword
    search works. A repo that already has a snapshot keeps it until this one is done.

    Raises JobCancelled when the user cancelled: it must not go back in the queue."""
    until = datetime.now(UTC) + timedelta(seconds=wait)
    message = f"Daily embedding quota used up, continues at {until:%Y-%m-%d %H:%M} UTC"
    async with SessionLocal() as session:
        # Same order as in complete()
        first = Repository.current_snapshot_id.is_(None)
        await session.execute(switch_chat(snapshot_id, first))
        # queued with an error means paused: main.py's repo_response relies on it
        paused = update_job(
            snapshot_id, state="queued", attempts=IndexJob.attempts - 1, error=message
        )
        if await session.scalar(paused) is None:
            raise JobCancelled
        await session.commit()
    await job.moveToDelayed(round(until.timestamp() * 1000), token)
    logger.info("Snapshot %s paused: %s", snapshot_id, message)


async def process(job: Job, token: str) -> None:
    """Called by BullMQ once per attempt. Raising an error makes BullMQ retry
    (until job.attempts is used up); returning normally completes the job.
    DelayedError is the exception: it says that the job was paused."""
    try:
        await run(job, token)
    except JobCancelled:
        # Not a failure, so no retry: returning lets BullMQ drop the job
        logger.info("Snapshot %s: cancelled, stopped", job.data["snapshot_id"])


async def run(job: Job, token: str) -> None:
    """One attempt. Raises JobCancelled as soon as it notices a cancel: at the start,
    before each embedding batch, or when it wants to write the result."""
    snapshot_id = UUID(job.data["snapshot_id"])

    # attempts + 1 in SQL: counts every run, also across manual retries
    await mark_processing(snapshot_id, attempts=IndexJob.attempts + 1)

    try:
        # A call that hangs (a dead connection) never raises, and the worker keeps
        # renewing the job's lock, so BullMQ would wait forever: give up instead
        async with asyncio.timeout(ATTEMPT_TIMEOUT):
            await index_snapshot(snapshot_id)
    except DailyQuotaError as e:
        await pause(job, token, snapshot_id, e.wait)
        raise DelayedError from e
    except JobCancelled:
        raise
    except Exception:
        # The traceback; on_failed writes the failure to Postgres
        logger.exception("Snapshot %s: attempt failed", snapshot_id)
        raise

    await complete(snapshot_id)
    logger.info("Snapshot %s indexed", snapshot_id)


async def main() -> None:
    # Created inside the running event loop: the Worker starts polling right away.
    # Two jobs at a time (two repos index in parallel); scale further by adding
    # worker containers.
    worker = Worker(
        INDEX_QUEUE, process, {"connection": settings.redis_url, "concurrency": 2}
    )
    worker.on("failed", lambda job, error: start_task(record_failure(job, error)))
    worker.on("completed", lambda job, _: start_task(requeue_if_resumed(job)))

    # docker stop sends SIGTERM, a watchfiles reload sends SIGINT
    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGTERM, signal.SIGINT):
        loop.add_signal_handler(sig, stop.set)

    logger.info("Worker listening on queue %r", INDEX_QUEUE)
    await stop.wait()
    logger.info("Shutting down: finishing the current job first")
    await worker.close()  # waits for the running job, then disconnects
    await asyncio.gather(*pending)  # failures still being written to Postgres


if __name__ == "__main__":
    asyncio.run(main())
