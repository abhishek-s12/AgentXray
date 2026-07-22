"""optimization_plans

Revision ID: 006
Revises: 005
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '006'
down_revision = '005'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("""
    CREATE TABLE optimization_plans (
        id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        token_budget INTEGER NOT NULL,
        compress_with_llm BOOLEAN NOT NULL,
        plan_json JSONB NOT NULL,
        estimated_token_savings INTEGER NOT NULL,
        estimated_cost_savings_usd DOUBLE PRECISION NOT NULL,
        created_at BIGINT NOT NULL
    );
    """)
    op.execute("CREATE INDEX idx_optimization_plans_session_id ON optimization_plans(session_id);")

def downgrade() -> None:
    op.execute("DROP TABLE optimization_plans;")
