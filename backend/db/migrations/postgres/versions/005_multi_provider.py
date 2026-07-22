"""multi_provider

Revision ID: 005
Revises: 004
"""
from alembic import op

# revision identifiers, used by Alembic.
revision = '005'
down_revision = '004'
branch_labels = None
depends_on = None

def upgrade() -> None:
    op.execute("ALTER TABLE events ADD COLUMN provider TEXT NOT NULL DEFAULT 'anthropic';")
    op.execute("ALTER TABLE events ADD COLUMN model TEXT NULL;")
    op.execute("ALTER TABLE events ADD COLUMN reasoning_tokens INTEGER NULL;")

    op.execute("CREATE INDEX idx_events_session_provider ON events(session_id, provider);")

    op.execute("""
    CREATE TABLE provider_pricing (
        provider TEXT NOT NULL,
        model TEXT NOT NULL,
        input_price_per_million DOUBLE PRECISION NOT NULL,
        output_price_per_million DOUBLE PRECISION NOT NULL,
        reasoning_price_per_million DOUBLE PRECISION NULL,
        effective_from BIGINT NOT NULL,
        PRIMARY KEY (provider, model, effective_from)
    );
    """)

    # Seed pricing values
    op.execute("""
    INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
    VALUES 
    ('anthropic', 'claude-sonnet-4-6', 3.00, 15.00, NULL, 0),
    ('anthropic', 'claude-opus-4-6', 15.00, 75.00, NULL, 0),
    ('anthropic', 'default', 3.00, 15.00, NULL, 0),
    ('openai', 'gpt-5', 5.00, 15.00, 15.00, 0),
    ('openai', 'gpt-5-mini', 0.15, 0.60, 0.60, 0),
    ('openai', 'default', 5.00, 15.00, 15.00, 0),
    ('gemini', 'gemini-3-pro', 1.25, 3.75, NULL, 0),
    ('gemini', 'gemini-3-flash', 0.075, 0.30, NULL, 0),
    ('gemini', 'default', 1.25, 3.75, NULL, 0),
    ('ollama', 'local', 0.0, 0.0, NULL, 0),
    ('ollama', 'default', 0.0, 0.0, NULL, 0),
    ('custom', 'default', 0.0, 0.0, NULL, 0);
    """)

def downgrade() -> None:
    op.execute("DROP TABLE provider_pricing;")
    op.execute("DROP INDEX idx_events_session_provider;")
    op.execute("ALTER TABLE events DROP COLUMN reasoning_tokens;")
    op.execute("ALTER TABLE events DROP COLUMN model;")
    op.execute("ALTER TABLE events DROP COLUMN provider;")
