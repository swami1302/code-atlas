from datetime import timedelta
from uuid import UUID

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from github import RepoRef
from models import (
    Conversation,
    IndexJob,
    Message,
    Repository,
    RepoSnapshot,
    User,
)

# What one user may do in 24 hours, so that nobody can use up the AI quota for everyone.
# There is no counter to keep or reset: we count the rows that are saved anyway. The
# user_usage view counts the same rows; change both together.
#
# Call a check before saving, in the same transaction. The user's row stays locked until
# the commit, so two requests at the same moment can't both be the last one allowed.

WINDOW = timedelta(hours=24)  # rolling: a question stops counting 24 hours later
# Runs of one commit's indexing job before retries have to wait: 3 submits, which the
# queue tries 3 times each (jobs.py)
MAX_RUNS = 9


async def lock_user(session: AsyncSession, user_id: UUID) -> None:
    # A query of its own: the next one then sees what was saved while this one waited
    await session.execute(select(User.id).where(User.id == user_id).with_for_update())


# The two counts, for the checks below and for GET /usage, so the page can't show another
# number than the one that decides


async def count_questions(session: AsyncSession, user_id: UUID) -> int:
    return await session.scalar(
        select(func.count(Message.id))
        .join(Conversation, Conversation.id == Message.conversation_id)
        .where(
            Conversation.user_id == user_id, Message.created_at > func.now() - WINDOW
        )
    )


async def count_repos(session: AsyncSession, user_id: UUID) -> int:
    return await session.scalar(
        select(func.count(IndexJob.id)).where(
            IndexJob.requested_by == user_id, IndexJob.created_at > func.now() - WINDOW
        )
    )


async def check_questions(session: AsyncSession, user_id: UUID) -> None:
    """Answer 429 to a user with no questions left."""
    await lock_user(session, user_id)
    if await count_questions(session, user_id) >= settings.questions_per_day:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You've used your {settings.questions_per_day} questions for the last "
            "24 hours. Try again later.",
        )


async def check_repo(session: AsyncSession, user_id: UUID, ref: RepoRef) -> None:
    """Answer 429 to a user with no new repos left, or when a repo keeps failing or
    being cancelled. Only a commit that nobody has added yet is new: adding a known one
    starts no new work."""
    await lock_user(session, user_id)
    result = await session.execute(
        select(
            IndexJob.state,
            IndexJob.attempts,
            (IndexJob.updated_at > func.now() - WINDOW).label("recent"),
        )
        .join(RepoSnapshot, RepoSnapshot.id == IndexJob.snapshot_id)
        .join(Repository, Repository.id == RepoSnapshot.repository_id)
        .where(
            Repository.owner == ref.owner,
            Repository.name == ref.name,
            RepoSnapshot.commit_sha == ref.commit_sha,
        )
    )
    job = result.first()
    if job is not None:
        # A retry adds no row to count, so it has its own limit, shared by all users
        stopped = job.state in ("failed", "cancelled")
        if stopped and job.attempts >= MAX_RUNS and job.recent:
            raise HTTPException(
                status.HTTP_429_TOO_MANY_REQUESTS,
                f"Indexing {ref.owner}/{ref.name} was started too many times. "
                "Try again tomorrow.",
            )
        return

    if await count_repos(session, user_id) >= settings.repos_per_day:
        raise HTTPException(
            status.HTTP_429_TOO_MANY_REQUESTS,
            f"You've added your {settings.repos_per_day} new repositories for the last "
            "24 hours. Try again later.",
        )
