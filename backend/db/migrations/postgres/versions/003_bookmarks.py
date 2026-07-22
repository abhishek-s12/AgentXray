"""bookmarks

Revision ID: 003
Revises: 002
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '003'
down_revision = '002'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("""
    CREATE TABLE bookmarks (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
        note TEXT NOT NULL,
        created_at BIGINT NOT NULL
    );
    """)
    op.execute("CREATE INDEX idx_bookmarks_session_id ON bookmarks(session_id);")

def downgrade() -> None:
    op.execute("DROP TABLE bookmarks;")
