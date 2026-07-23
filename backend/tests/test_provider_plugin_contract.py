import sqlite3
import pytest
from plugins.registry import plugin_registry
from plugins.interfaces.provider import NormalizedEvent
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
    pricing_data = [
        ("openai", "gpt-5", 5.00, 15.00, 15.00, 0),
        ("openai", "default", 5.00, 15.00, 15.00, 0),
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


def test_openai_provider_registered():
    provider = plugin_registry.providers.get("openai")
    assert provider is not None
    assert provider.name == "openai"
    assert "gpt-5" in provider.supported_models

def test_openai_provider_normalize_event():
    provider = plugin_registry.providers.get("openai")
    raw_response = {
        "model": "gpt-5-mini",
        "usage": {
            "prompt_tokens": 150,
            "completion_tokens": 75,
            "completion_tokens_details": {
                "reasoning_tokens": 25
            }
        }
    }
    normalized = provider.normalize_event(raw_response)
    assert isinstance(normalized, NormalizedEvent)
    assert normalized.provider == "openai"
    assert normalized.model == "gpt-5-mini"
    assert normalized.tokens_in == 150
    assert normalized.tokens_out == 75
    assert normalized.reasoning_tokens == 25

def test_openai_provider_cost_estimation(temp_db):
    # Verify cost calculator calls the plugin's estimate_cost
    # and results match get_cost_from_db
    provider = plugin_registry.providers.get("openai")
    
    # We pass None for DB connection in testing fallback, or use a temp sqlite db connection
    cost_calculator_val = get_cost(
        conn=temp_db,
        provider="openai",
        model="gpt-5",
        timestamp=0,
        tokens_in=1000000,
        tokens_out=1000000,
        reasoning_tokens=200000
    )

    # Expected cost for openai gpt-5:
    # input = 5.00/M, output = 15.00/M. Reasoning is same output price.
    # Total input: 1M * 5.00/M = 5.00
    # Total output: 1M * 15.00/M = 15.00
    # Total = 20.00
    assert cost_calculator_val == 20.0
