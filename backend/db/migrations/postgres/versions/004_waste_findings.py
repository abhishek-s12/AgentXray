"""waste_findings

Revision ID: 004
Revises: 003
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '004'
down_revision = '003'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("""
    CREATE TABLE waste_findings (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        rule_id TEXT NOT NULL,
        severity TEXT NOT NULL,
        title TEXT NOT NULL,
        description TEXT NOT NULL,
        related_event_ids JSONB NOT NULL,
        estimated_wasted_tokens INTEGER NOT NULL,
        suggestion TEXT NOT NULL,
        computed_at BIGINT NOT NULL
    );
    """)
    op.execute("CREATE INDEX idx_waste_findings_session_id ON waste_findings(session_id);")

def downgrade() -> None:
    op.execute("DROP TABLE waste_findings;")
