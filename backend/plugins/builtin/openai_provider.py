from typing import Any, List, Optional
from plugins.interfaces.provider import ProviderPlugin, NormalizedEvent

class OpenAIProvider(ProviderPlugin):
    name = "openai"
    supported_models = ["gpt-5", "gpt-5-mini", "default"]

    def normalize_event(self, raw_response: dict) -> NormalizedEvent:
        """Convert a provider-specific API response into AgentXray's
        normalized event fields (tokens_in, tokens_out, reasoning_tokens,
        provider, model)."""
        model = raw_response.get("model", "unknown")
        tokens_in = 0
        tokens_out = 0
        reasoning_tokens = None

        if "usage" in raw_response and raw_response["usage"]:
            usage = raw_response["usage"]
            tokens_in = usage.get("prompt_tokens", 0)
            tokens_out = usage.get("completion_tokens", 0)
            
            # reasoning tokens
            details = usage.get("completion_tokens_details")
            if isinstance(details, dict):
                reasoning_tokens = details.get("reasoning_tokens")

        return NormalizedEvent(
            provider=self.name,
            model=model,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            reasoning_tokens=reasoning_tokens
        )

    def estimate_cost(
        self,
        model: str,
        tokens_in: int,
        tokens_out: int,
        reasoning_tokens: Optional[int],
        db_conn: Any = None,
        timestamp: int = 0
    ) -> float:
        # Delegates to Phase 5's cost_calculator by default
        from services.cost_calculator import get_cost_from_db
        return get_cost_from_db(
            conn=db_conn,
            provider=self.name,
            model=model,
            timestamp=timestamp,
            tokens_in=tokens_in,
            tokens_out=tokens_out,
            reasoning_tokens=reasoning_tokens
        )
