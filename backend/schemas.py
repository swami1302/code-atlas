from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from pydantic import BaseModel, ConfigDict, StringConstraints

# API request/response shapes (JSON). Database tables live in models.py.


class ApiResponse[T](BaseModel):
    """Envelope for every successful response. Errors use the same keys, with
    "errors" instead of "data" (see errors.py)."""

    success: bool = True
    message: str
    data: T | None = None


class UserResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # built from a User row

    id: UUID
    username: str
    avatar_url: str


class AddRepoRequest(BaseModel):
    url: str


class AskRequest(BaseModel):
    # Trimmed, then 1-2000 characters: no empty questions, and nobody pastes a
    # novel into the LLM's token budget
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
    # The chat to add this question to; none starts a new chat
    conversation_id: UUID | None = None
    # The baseline: one search with the question as written, then one LLM call
    single_shot: bool = False


class RepoResponse(BaseModel):
    repository_id: UUID
    owner: str
    name: str
    default_branch: str
    snapshot_id: UUID
    commit_sha: str
    job_id: UUID
    state: str
    # Waiting for tomorrow's embedding quota; chat is already open
    paused: bool
    # Questions can be asked. True while a newer commit is being indexed: until that is
    # done, they search the version before it.
    searchable: bool
    indexed_at: datetime | None  # only when completed
    chats: int | None = None  # the user's own chats about it; only counted for the list


class UsageResponse(BaseModel):
    """What the user did in the last 24 hours, and how much is allowed (limits.py)."""

    questions: int
    questions_limit: int
    repos: int
    repos_limit: int


class ConversationResponse(BaseModel):
    # Lets it be built straight from a Conversation row (reads its attributes)
    model_config = ConfigDict(from_attributes=True)

    id: UUID
    title: str
    created_at: datetime


# An old chat's messages, in the shape the chat UI already draws (frontend/lib/ask.ts)


class StepResponse(BaseModel):
    name: str
    arguments: dict[str, Any] | str
    done: bool = True  # saved steps are always finished
    labels: list[str]
    note: str


class AnswerResponse(BaseModel):
    text: str
    stopped_by: str
    citations: dict[str, dict[str, Any]]
    # {input_tokens, total_tokens}; None for answers saved before it was recorded
    usage: dict[str, int] | None = None


class MessageResponse(BaseModel):
    id: UUID
    question: str
    status: str
    steps: list[StepResponse]
    answer: AnswerResponse | None  # only when done
    error: dict[str, Any] | None  # only when failed
