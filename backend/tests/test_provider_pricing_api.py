import sqlite3
import pytest

def test_get_providers_pricing_effective_only(client, test_db):
    # Insert older and newer pricing rows for Claude Sonnet 4.6
    conn = sqlite3.connect(test_db)
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
            VALUES ('anthropic', 'claude-sonnet-4-6', 1.00, 5.00, NULL, 10);
            """
        )
        cursor.execute(
            """
            INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
            VALUES ('anthropic', 'claude-sonnet-4-6', 2.00, 10.00, NULL, 20);
            """
        )
        conn.commit()
    finally:
        conn.close()

    # Query the provider pricing API
    res = client.get("/providers/pricing")
    assert res.status_code == 200
    pricing = res.json()

    # Find the Claude Sonnet 4.6 pricing row in the response
    sonnet_rows = [p for p in pricing if p["provider"] == "anthropic" and p["model"] == "claude-sonnet-4-6"]
    
    # Assert we only got exactly one row for Sonnet 4.6, and it's the one with the latest effective_from (20)
    assert len(sonnet_rows) == 1
    assert sonnet_rows[0]["effective_from"] == 20
    assert sonnet_rows[0]["input_price_per_million"] == 2.00
    assert sonnet_rows[0]["output_price_per_million"] == 10.00
