"""init

Revision ID: 001
Revises: None
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '001'
down_revision = None
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("""
    CREATE TABLE events (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        parent_id TEXT NULL REFERENCES events(id),
        type TEXT NOT NULL,
        timestamp BIGINT NOT NULL,
        duration_ms BIGINT NULL,
        tokens_in INTEGER NULL,
        tokens_out INTEGER NULL,
        metadata JSONB NULL
    );
    """)

    op.execute("""
    CREATE TABLE file_relevance (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        event_id TEXT NOT NULL REFERENCES events(id),
        file_path TEXT NOT NULL,
        tokens_cost INTEGER NOT NULL,
        symbol_overlap_score DOUBLE PRECISION NOT NULL,
        embedding_similarity_score DOUBLE PRECISION NOT NULL,
        relevance_score DOUBLE PRECISION NOT NULL,
        is_wasted BOOLEAN NOT NULL
    );
    """)

    op.execute("CREATE INDEX idx_events_session_id ON events(session_id);")
    op.execute("CREATE INDEX idx_events_parent_id ON events(parent_id);")
    op.execute("CREATE INDEX idx_file_relevance_session_id ON file_relevance(session_id);")

def downgrade() -> None:
    op.execute("DROP TABLE file_relevance;")
    op.execute("DROP TABLE events;")
