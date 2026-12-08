from typing import Annotated
from uuid import UUID

from pydantic import BaseModel, StringConstraints

# API request/response shapes (JSON). Database tables live in models.py.


class ApiResponse[T](BaseModel):
    """Envelope for every successful response. Errors use the same keys, with
    "errors" instead of "data" (see errors.py)."""

    success: bool = True
    message: str
    data: T | None = None


class AddRepoRequest(BaseModel):
    url: str


class AskRequest(BaseModel):
    # Trimmed, then 1-2000 characters: no empty questions, and nobody pastes a
    # novel into the LLM's token budget
    question: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)
    ]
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
