import sqlite3
import pytest
from services.cost_calculator import get_cost

@pytest.fixture
def temp_db():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute(
        """
        CREATE TABLE provider_pricing (
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            input_price_per_million REAL NOT NULL,
            output_price_per_million REAL NOT NULL,
            reasoning_price_per_million REAL NULL,
            effective_from INTEGER NOT NULL,
            PRIMARY KEY (provider, model, effective_from)
        );
        """
    )
    # Seed mock pricing data
    pricing_data = [
        # Anthropic (effective from 0)
        ("anthropic", "claude-sonnet-4-6", 3.00, 15.00, None, 0),
        ("anthropic", "default", 3.00, 15.00, None, 0),
        # OpenAI (effective from 0)
        ("openai", "gpt-5", 5.00, 15.00, 15.00, 0),
        ("openai", "default", 5.00, 15.00, 15.00, 0),
        # OpenAI (historical price change: effective from 1000)
        ("openai", "gpt-5", 4.00, 12.00, 12.00, 1000),
    ]
    cursor.executemany(
        """
        INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
        VALUES (?, ?, ?, ?, ?, ?);
        """,
        pricing_data
    )
    conn.commit()
    yield conn
    conn.close()

def test_cost_lookup_exact(temp_db):
    # gpt-5 at timestamp 0: input=5.00, output=15.00, reasoning=15.00
    cost = get_cost(temp_db, "openai", "gpt-5", timestamp=0, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    # expected: (1M/1M * 5) + (1M/1M * 15) = 20.0
    assert cost == 20.0

def test_cost_lookup_with_reasoning(temp_db):
    # gpt-5 at timestamp 0: input=5.00, output=15.00, reasoning=15.00
    # reasoning tokens: 200,000, output tokens: 1,000,000
    # expected: (1M/1M * 5) + (800k/1M * 15) + (200k/1M * 15) = 5 + 12 + 3 = 20.0
    cost = get_cost(temp_db, "openai", "gpt-5", timestamp=0, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=200000)
    assert cost == 20.0

def test_cost_fallback_to_default_model(temp_db):
    # unknown model 'gpt-custom' -> falls back to 'default' model for openai: input=5.00, output=15.00
    cost = get_cost(temp_db, "openai", "gpt-custom", timestamp=0, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    assert cost == 20.0

    # null model -> falls back to 'default' model
    cost = get_cost(temp_db, "openai", None, timestamp=0, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    assert cost == 20.0

def test_historical_pricing_lookup(temp_db):
    # gpt-5 before timestamp 1000 (e.g. 500) -> should pick effective_from=0 pricing ($5 / $15)
    cost_early = get_cost(temp_db, "openai", "gpt-5", timestamp=500, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    assert cost_early == 20.0

    # gpt-5 at/after timestamp 1000 (e.g. 1000) -> should pick effective_from=1000 pricing ($4 / $12)
    cost_late = get_cost(temp_db, "openai", "gpt-5", timestamp=1000, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    # expected: (1M/1M * 4) + (1M/1M * 12) = 16.0
    assert cost_late == 16.0

def test_fallback_unknown_provider(temp_db):
    # provider not in database -> falls back to settings.default_unknown_provider_cost_per_million (which defaults to 0.0)
    cost = get_cost(temp_db, "unknown-provider", "model", timestamp=100, tokens_in=1000000, tokens_out=1000000, reasoning_tokens=0)
    assert cost == 0.0
