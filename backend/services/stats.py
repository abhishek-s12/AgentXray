def calculate_estimated_cost(
    tokens_in: int,
    tokens_out: int,
    cost_input_per_million: float,
    cost_output_per_million: float
) -> float:
    """
    Calculates estimated session cost in USD based on input and output token counts.
    """
    cost_in = (tokens_in / 1_000_000.0) * cost_input_per_million
    cost_out = (tokens_out / 1_000_000.0) * cost_output_per_million
    return round(cost_in + cost_out, 6)
