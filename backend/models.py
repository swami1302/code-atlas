import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    MetaData,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, TSVECTOR
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

# Postgres 18 built-in: time-ordered UUIDs keep primary-key indexes compact.
UUIDV7 = text("uuidv7()")


# Every table class subclasses Base; Alembic reads Base.metadata for autogenerate.
class Base(DeclarativeBase):
    # Predictable constraint names, so Alembic can drop/alter them later
    metadata = MetaData(
        naming_convention={
            "ix": "ix_%(column_0_label)s",
            "uq": "uq_%(table_name)s_%(column_0_N_name)s",
            "ck": "ck_%(table_name)s_%(constraint_name)s",
            "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
            "pk": "pk_%(table_name)s",
        }
    )


class User(Base):
    """Someone who signed in with GitHub. No email and no GitHub token: nothing needs
    them."""

    __tablename__ = "users"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    # GitHub's number for the account. Who a user is depends on this, never on the
    # username: that can be changed, and then taken by someone else.
    github_id: Mapped[int] = mapped_column(BigInteger, unique=True)
    # Only for the UI; updated at every sign-in
    username: Mapped[str] = mapped_column(String)
    avatar_url: Mapped[str] = mapped_column(String)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class RefreshToken(Base):
    """Gets a signed-in browser a new access token (JWT), once: each use also replaces
    the refresh token itself. Used ones are kept until they expire, because a second use
    means that someone has a copy."""

    __tablename__ = "refresh_tokens"

    # SHA-256 of the token, as hex. The token itself is only in the browser's cookie,
    # so a leaked database doesn't let anyone sign in. The primary key, since a row is
    # only ever looked up by it.
    token_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE")
    )
    # Shared by all the tokens that followed from one sign-in, so they can be deleted
    # together: when the user signs out, or when a used token comes back
    sign_in_id: Mapped[uuid.UUID] = mapped_column(server_default=UUIDV7)
    # When the token was used and replaced; NULL for the one still in use
    updated_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Repository(Base):
    """A GitHub project (e.g. fastapi/fastapi). One row per repo, however many users
    have it: who does is in user_repos."""

    __tablename__ = "repositories"
    __table_args__ = (UniqueConstraint("owner", "name"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    owner: Mapped[str] = mapped_column(String)
    name: Mapped[str] = mapped_column(String)
    default_branch: Mapped[str] = mapped_column(String)
    # The live snapshot chat uses; switched in one UPDATE when its indexing completes. A
    # new repo gets it already when its indexing pauses (worker.py).
    # use_alter: the two tables reference each other, so this FK is added after both exist.
    # Autogenerate gets this wrong: migrations must add it with op.create_foreign_key.
    current_snapshot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("repo_snapshots.id", use_alter=True, ondelete="SET NULL")
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class UserRepo(Base):
    """A repo in a user's list. Users only see the repos in their own list, but the same
    repo is indexed once for everyone who has it."""

    __tablename__ = "user_repos"

    # Both together are the primary key, so a repo can't be in one list twice. Its index
    # starts with user_id, so it also finds a user's list.
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), primary_key=True
    )
    # Its own index answers the other question: who else has this repo?
    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), primary_key=True, index=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class RepoSnapshot(Base):
    """A repository at one exact commit. Files and chunks will belong to a snapshot."""

    __tablename__ = "repo_snapshots"
    __table_args__ = (UniqueConstraint("repository_id", "commit_sha"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    repository_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE")
    )
    commit_sha: Mapped[str] = mapped_column(String(40))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class Chunk(Base):
    """One searchable piece of a file in one snapshot: a function, method or class,
    a run of loose code, or a few paragraphs of a doc. The unit of search and
    citation; its vector will live in chunk_embeddings."""

    __tablename__ = "chunks"
    # Chunks never overlap, so only one starts on a given line of a file. The index
    # (snapshot_id first) also serves "all chunks of this snapshot": every search
    # and the delete before a retry filter on it.
    __table_args__ = (
        UniqueConstraint("snapshot_id", "path", "start_line"),
        # GIN: an inverted index (word -> rows), so keyword search looks a word up
        # instead of reading every chunk
        Index("ix_chunks_search_tsv", "search_tsv", postgresql_using="gin"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    snapshot_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("repo_snapshots.id", ondelete="CASCADE")
    )
    path: Mapped[str] = mapped_column(Text)  # inside the repo, e.g. backend/worker.py
    language: Mapped[str] = mapped_column(String(20))
    # 1-based, inclusive: the citation backend/worker.py:20-26
    start_line: Mapped[int]
    end_line: Mapped[int]
    # e.g. "set_job" or "Context.__init__"; NULL for loose code and docs
    symbol: Mapped[str | None] = mapped_column(Text)
    kind: Mapped[str | None] = mapped_column(String(20))  # function, method, class, ...
    # Only on pieces 2+ of a split function: its def line(s), which those pieces lack
    signature: Mapped[str | None] = mapped_column(Text)
    content: Mapped[str] = mapped_column(Text)  # the exact lines, shown in citations
    # sha256 hex of the text that gets embedded (path > symbol, signature, content):
    # the same hash in a later commit means the existing vector is reused
    content_hash: Mapped[str] = mapped_column(String(64))
    # Text search vector for keyword search: each word of the embed text (names
    # split into parts by chunking.split_identifiers) with its positions, e.g.
    # 'get':4,8 'getuser':6,10. Built by Postgres to_tsvector('simple', ...) on insert.
    search_tsv: Mapped[str] = mapped_column(TSVECTOR)


class ChunkEmbedding(Base):
    """The vector for one embed text under one model. Keyed by content_hash, not
    by chunk: every chunk with the same text (in any snapshot or repo) shares one
    row, so unchanged code is never embedded twice. No FK to chunks for the same
    reason: there is no single parent row."""

    __tablename__ = "chunk_embeddings"

    content_hash: Mapped[str] = mapped_column(String(64), primary_key=True)
    # Model name + size, e.g. "gemini-embedding-2:1536": a new model or size gets
    # its own rows instead of overwriting these
    model: Mapped[str] = mapped_column(String(50), primary_key=True)
    # Untyped vector (no fixed size): one column holds every model's vectors.
    # Search indexes are per model (Phase 2) and cast to that model's size.
    embedding: Mapped[list[float]] = mapped_column(Vector())


# HNSW: a graph linking each vector to its near neighbours, so a search walks a
# few hundred vectors instead of comparing the query with all of them. One index
# per model: a partial index (WHERE model = ...) over only that model's rows,
# cast to its size, since HNSW needs a fixed size and the column has none.
# Searches must repeat the exact cast (embedding::vector(1536)) and filter on the
# same model, or Postgres can't use this index.
Index(
    "ix_chunk_embeddings_gemini_1536",
    func.cast(ChunkEmbedding.embedding, Vector(1536)).label("embedding"),
    postgresql_using="hnsw",
    # Cosine distance (<=>), the measure the search sorts by
    postgresql_ops={"embedding": "vector_cosine_ops"},
    postgresql_where=ChunkEmbedding.model == "gemini-embedding-2:1536",
)


# cancelled: a user stopped it. It stays stopped until the repo is added again.
JOB_STATES = ("queued", "processing", "completed", "failed", "cancelled")


class IndexJob(Base):
    """Indexing work for one snapshot. Postgres is the source of truth for job state;
    BullMQ only delivers the job to a worker."""

    __tablename__ = "index_jobs"
    __table_args__ = (
        # One job per snapshot: a retry reuses the row (BullMQ jobId = snapshot:<id>)
        UniqueConstraint("snapshot_id"),
        CheckConstraint(f"state IN {JOB_STATES}", name="state"),
    )

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    # NULL once the repo is deleted. The row stays, because it counts towards the user's
    # new repos per day: deleting a repo must not give one back.
    snapshot_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("repo_snapshots.id", ondelete="SET NULL")
    )
    # Who added the repo, to limit new repos per user. NULL for jobs from before
    # sign-in, or when the user is deleted: the repo is shared, so it stays.
    requested_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    state: Mapped[str] = mapped_column(String(20), server_default="queued")
    attempts: Mapped[int] = mapped_column(server_default="0")
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    # onupdate only fires on SQLAlchemy UPDATEs, not on raw SQL
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class Conversation(Base):
    """One chat thread about one repo. Belongs to the repo, not to a snapshot, so a
    chat carries on after a re-index."""

    __tablename__ = "conversations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    # NULL once the user deleted the chat, or the repo from their list. The chat's text
    # is erased then, but its rows stay, because its questions count towards the user's
    # daily limit: deleting must not give them back.
    repository_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("repositories.id", ondelete="CASCADE"), index=True
    )
    # Whose chat it is: only this user can see it or add to it
    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), index=True
    )
    # The first question, shown in the sidebar. Copied here so the sidebar doesn't
    # have to look up every chat's first message.
    title: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


MESSAGE_STATUSES = ("stopped", "done", "failed")


class Message(Base):
    """One question together with its answer. Saved when the question is asked, then
    updated when it ends."""

    __tablename__ = "messages"
    __table_args__ = (CheckConstraint(f"status IN {MESSAGE_STATUSES}", name="status"),)

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, server_default=UUIDV7)
    conversation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("conversations.id", ondelete="CASCADE"), index=True
    )
    question: Mapped[str] = mapped_column(Text)
    # Starts as stopped. If the tab is closed or the server dies, our code gets no
    # chance to save anything, and the row is already right.
    status: Mapped[str] = mapped_column(String(20), server_default="stopped")
    # The code version the answer is about. The sha, not a snapshot id: deleting an
    # old snapshot one day must not delete or break chats.
    commit_sha: Mapped[str] = mapped_column(String(40))
    answer: Mapped[str | None] = mapped_column(Text)  # only when done
    stopped_by: Mapped[str | None] = mapped_column(String(20))  # see agent.Answer
    # As the UI gets it: {"c1": {path, start_line, end_line, url, text}}. JSON, since
    # it is only ever loaded whole, together with its answer.
    citations: Mapped[dict] = mapped_column(JSONB, server_default=text("'{}'"))
    # {message, retryable}, only when failed. none_as_null: Python's None is saved as
    # SQL NULL, not as the JSON value null.
    error: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    # Tokens the answer used, summed over every LLM call: {input_tokens,
    # total_tokens}; output is the difference. Only when done.
    usage: Mapped[dict | None] = mapped_column(JSONB(none_as_null=True))
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )


class ToolCallLog(Base):
    """One tool call the agent made for a message. Shows which searches failed: they
    become benchmark questions (Phase 3). Also redraws the steps in old chats."""

    __tablename__ = "tool_calls"

    message_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("messages.id", ondelete="CASCADE"), primary_key=True
    )
    # 0, 1, 2, ...: the order the agent made the calls in
    position: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    # An object, or a string when the LLM wrote broken JSON
    arguments: Mapped[dict | str] = mapped_column(JSONB)
    # [{label, path, start_line, end_line}], without the code, to keep rows small.
    # Empty: the call found nothing.
    results: Mapped[list] = mapped_column(JSONB)
    note: Mapped[str] = mapped_column(Text)  # e.g. "File not found: main.py"
    # Does the answer cite any of the results? NULL: there is no answer to check
    used: Mapped[bool | None]
