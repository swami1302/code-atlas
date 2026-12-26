"""user usage and repo status views

Revision ID: a96abc38076b
Revises: 88c7588004fb
Create Date: 2026-12-25 15:33:59.856468+00:00

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "a96abc38076b"
down_revision: str | Sequence[str] | None = "88c7588004fb"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # Two views for looking at the database by hand; the app doesn't read them. Alembic
    # doesn't generate views. To change a column that a view uses, drop the view first.

    # One row per user: what counts towards the daily limits
    op.execute("""
        CREATE VIEW user_usage AS
        SELECT
            u.id,
            u.username,
            (
                SELECT count(*)
                FROM messages m
                JOIN conversations c ON c.id = m.conversation_id
                WHERE c.user_id = u.id
                    AND m.created_at > now() - interval '24 hours'
            ) AS questions_24h,
            (
                SELECT count(*)
                FROM index_jobs j
                WHERE j.requested_by = u.id
                    AND j.created_at > now() - interval '24 hours'
            ) AS repos_24h
        FROM users u
    """)

    # One row per indexed version of a repo. LEFT JOINs, so a repo with no snapshot, job
    # or known user is still listed. is_current: the version that questions use.
    op.execute("""
        CREATE VIEW repo_status AS
        SELECT
            r.owner || '/' || r.name AS repo,
            left(s.commit_sha, 7) AS commit,
            s.id = r.current_snapshot_id AS is_current,
            j.state,
            j.attempts,
            j.error,
            u.username AS added_by,
            j.created_at,
            j.updated_at
        FROM repositories r
        LEFT JOIN repo_snapshots s ON s.repository_id = r.id
        LEFT JOIN index_jobs j ON j.snapshot_id = s.id
        LEFT JOIN users u ON u.id = j.requested_by
    """)


def downgrade() -> None:
    """Downgrade schema."""
    op.execute("DROP VIEW repo_status")
    op.execute("DROP VIEW user_usage")
