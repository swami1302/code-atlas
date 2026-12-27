import logging
from uuid import UUID

from sqlalchemy import ColumnElement, delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

import limits
from agent import ToolDone
from db import SessionLocal
from models import Conversation, Message, RepoSnapshot, ToolCallLog

logger = logging.getLogger(__name__)

# How many earlier questions and answers the LLM gets to see. Enough for follow-ups;
# more would cost tokens in every LLM call.
HISTORY_LIMIT = 5

# Saves chats, in two steps: save_question when the question is asked, save_result when
# it ends. If the second never happens (Stop, closed tab, crash), the message keeps the
# status it starts with: stopped.


async def save_question(
    user_id: UUID, snapshot_id: UUID, question: str, conversation_id: UUID | None
) -> Message | None:
    """Save a user's question, in a new conversation if no id is given. None if the
    user has no such conversation about this repo. A 429 if they have no questions
    left."""
    async with SessionLocal() as session:
        await limits.check_questions(session, user_id)
        snapshot = await session.get_one(RepoSnapshot, snapshot_id)
        if conversation_id is None:
            conversation = Conversation(
                repository_id=snapshot.repository_id, user_id=user_id, title=question
            )
            session.add(conversation)
            # Sends the INSERT now: the message needs the id Postgres gives it
            await session.flush()
        else:
            # Locked, so it can't be deleted before the question is saved
            conversation = await session.get(
                Conversation, conversation_id, with_for_update=True
            )
            if (
                conversation is None
                or conversation.user_id != user_id
                or conversation.repository_id != snapshot.repository_id
            ):
                return None
        message = Message(
            conversation_id=conversation.id,
            question=question,
            commit_sha=snapshot.commit_sha,
        )
        session.add(message)
        await session.commit()  # one transaction: no conversation without a message
        return message


async def erase_chats(
    session: AsyncSession, user_id: UUID, which: ColumnElement[bool]
) -> bool:
    """Erase the user's chats that match `which` (one chat, or all about a repo), in the
    caller's transaction. False if there are none. The text and the steps go. The empty
    rows stay, without the repo: limits.py counts them, so deleting doesn't give
    questions back. And they can't come back when the user adds the repo again."""
    # Locked until the commit: an answer that is still running is saved before this, and
    # erased here, or after it, when save_result sees that the chat has no repo any more
    result = await session.scalars(
        select(Conversation.id)
        .where(
            Conversation.user_id == user_id,
            Conversation.repository_id.is_not(None),  # not erased already
            which,
        )
        .with_for_update()
    )
    mine = result.all()
    messages = select(Message.id).where(Message.conversation_id.in_(mine))
    for statement in (
        delete(ToolCallLog).where(ToolCallLog.message_id.in_(messages)),
        update(Message)
        .where(Message.conversation_id.in_(mine))
        .values(question="", answer=None, citations={}, error=None, usage=None),
        update(Conversation)
        .where(Conversation.id.in_(mine))
        .values(title="", repository_id=None),
    ):
        # False: no loaded objects to keep in step with the database
        await session.execute(statement.execution_options(synchronize_session=False))
    return bool(mine)


async def load_history(conversation_id: UUID) -> list[tuple[str, str]]:
    """The chat's last few (question, answer) pairs, oldest first. Only answered
    questions: a stopped or failed one has nothing to remember."""
    async with SessionLocal() as session:
        rows = await session.execute(
            select(Message.question, Message.answer)
            .where(
                Message.conversation_id == conversation_id,
                Message.status == "done",
                Message.answer != "",
            )
            .order_by(Message.id.desc())  # newest first, so LIMIT keeps the newest
            .limit(HISTORY_LIMIT)
        )
    return [(row.question, row.answer) for row in reversed(rows.all())]


async def save_result(
    message_id: UUID,
    calls: list[dict],
    results: list[ToolDone],
    *,
    answer: dict | None = None,
    error: dict | None = None,
) -> None:
    """Save how a question ended, with its answer or its error, and log its tool calls.
    calls, answer and error are what the UI was sent. Never raises: if the database is
    down, the user still gets the answer."""
    if answer is not None:
        outcome = {
            "status": "done",
            "answer": answer["text"],
            "stopped_by": answer["stopped_by"],
            "citations": answer["citations"],
            "usage": answer["usage"],
        }
    else:
        outcome = {"status": "failed", "error": error}

    # The agent reports results in the order of its calls, so the two lists line up.
    # zip leaves out calls that were still running when it failed.
    tool_calls = [
        ToolCallLog(
            message_id=message_id,
            position=position,
            name=call["name"],
            arguments=call["arguments"],
            results=[
                {
                    "label": label,
                    "path": s.path,
                    "start_line": s.start_line,
                    "end_line": s.end_line,
                }
                for label, s in zip(result.labels, result.snippets, strict=True)
            ],
            note=result.note,
            # No answer: nothing to judge the results by
            used=None
            if answer is None
            else any(label in answer["citations"] for label in result.labels),
        )
        for position, (call, result) in enumerate(zip(calls, results))
    ]

    try:
        async with SessionLocal() as session:
            # Nothing to save when the user deleted the chat or its repo meanwhile. The
            # lock makes erase_chats wait until this is saved.
            chat = await session.scalar(
                select(Conversation.id)
                .join(Message, Message.conversation_id == Conversation.id)
                .where(
                    Message.id == message_id, Conversation.repository_id.is_not(None)
                )
                .with_for_update(of=Conversation)
            )
            if chat is None:
                return
            await session.execute(
                update(Message).where(Message.id == message_id).values(**outcome)
            )
            session.add_all(tool_calls)
            await session.commit()
    except Exception:
        logger.exception("Could not save the result of message %s", message_id)
