from typing import Optional, Any
from config import settings

def get_cost(
    conn: Any,
    provider: str,
    model: Optional[str],
    timestamp: int,
    tokens_in: int,
    tokens_out: int,
    reasoning_tokens: Optional[int]
) -> float:
    """
    Checks if a provider plugin is registered. If so, calls its estimate_cost method.
    Otherwise, falls back to the database-driven lookup.
    """
    from plugins.registry import plugin_registry
    import logging
    cost_logger = logging.getLogger("agentxray.cost")

    plugin = plugin_registry.providers.get(provider)
    if plugin:
        try:
            return plugin.estimate_cost(
                model=model or "default",
                tokens_in=tokens_in,
                tokens_out=tokens_out,
                reasoning_tokens=reasoning_tokens,
                db_conn=conn,
                timestamp=timestamp
            )
        except Exception as e:
            cost_logger.error(
                f"Error in estimate_cost for provider plugin '{provider}': {e}. Falling back to DB lookup.",
                exc_info=True
            )
            # Fall through to db-based calculation on error

    return get_cost_from_db(conn, provider, model, timestamp, tokens_in, tokens_out, reasoning_tokens)

def get_cost_from_db(
    conn: Any,
    provider: str,
    model: Optional[str],
    timestamp: int,
    tokens_in: int,
    tokens_out: int,
    reasoning_tokens: Optional[int]
) -> float:
    """
    Looks up provider_pricing for the given provider + model where effective_from <= timestamp,
    taking the most recent matching row.
    Falls back to a default rate for unknown/custom providers.
    """
    # 0. Check if conn is actually a repository backend instance
    if hasattr(conn, "get_pricing"):
        row = conn.get_pricing(provider, model, timestamp)
        return _calculate(row, tokens_in, tokens_out, reasoning_tokens)

    cursor = conn.cursor()

    # 1. Try to find the specific model pricing
    if model:
        cursor.execute(
            """
            SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
            FROM provider_pricing
            WHERE provider = ? AND model = ? AND effective_from <= ?
            ORDER BY effective_from DESC
            LIMIT 1;
            """,
            (provider, model, timestamp)
        )
        row = cursor.fetchone()
        if row:
            return _calculate(row, tokens_in, tokens_out, reasoning_tokens)

    # 2. Try to find the "default" model pricing for this provider
    cursor.execute(
        """
        SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
        FROM provider_pricing
        WHERE provider = ? AND model = 'default' AND effective_from <= ?
        ORDER BY effective_from DESC
        LIMIT 1;
        """,
        (provider, timestamp)
    )
    row = cursor.fetchone()
    if row:
        return _calculate(row, tokens_in, tokens_out, reasoning_tokens)

    # 3. Fallback to DEFAULT_UNKNOWN_PROVIDER_COST_PER_MILLION
    fallback_rate = getattr(settings, "default_unknown_provider_cost_per_million", 0.0)
    cost_in = (tokens_in / 1_000_000.0) * fallback_rate
    cost_out = (tokens_out / 1_000_000.0) * fallback_rate

    cost_reasoning = 0.0
    if reasoning_tokens and reasoning_tokens > 0:
        cost_reasoning = (reasoning_tokens / 1_000_000.0) * fallback_rate

    return round(cost_in + cost_out + cost_reasoning, 6)

def _calculate(row: Any, tokens_in: int, tokens_out: int, reasoning_tokens: Optional[int]) -> float:
    input_price = row["input_price_per_million"]
    output_price = row["output_price_per_million"]
    reasoning_price = row["reasoning_price_per_million"]

    cost_in = (tokens_in / 1_000_000.0) * input_price

    # Handle reasoning tokens separately if reasoning_price is defined
    r_tokens = reasoning_tokens if reasoning_tokens is not None else 0
    if reasoning_price is not None and r_tokens > 0:
        cost_reasoning = (r_tokens / 1_000_000.0) * reasoning_price
        other_out = max(0, tokens_out - r_tokens)
        cost_out = (other_out / 1_000_000.0) * output_price
        return round(cost_in + cost_out + cost_reasoning, 6)
    else:
        cost_out = (tokens_out / 1_000_000.0) * output_price
        return round(cost_in + cost_out, 6)
