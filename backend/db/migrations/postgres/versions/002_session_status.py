"""session_status

Revision ID: 002
Revises: 001
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '002'
down_revision = '001'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("""
    CREATE TABLE session_status (
        session_id TEXT PRIMARY KEY,
        started_at BIGINT NOT NULL,
        last_event_at BIGINT NOT NULL,
        ended_at BIGINT NULL,
        is_live BOOLEAN GENERATED ALWAYS AS (ended_at IS NULL) STORED
    );
    """)

def downgrade() -> None:
    op.execute("DROP TABLE session_status;")
