from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, List, Optional

@dataclass
class NormalizedEvent:
    provider: str
    model: str
    tokens_in: int
    tokens_out: int
    reasoning_tokens: Optional[int]

class ProviderPlugin(ABC):
    PLUGIN_API_VERSION = "1.0"
    name: str
    supported_models: List[str]

    @abstractmethod
    def normalize_event(self, raw_response: dict) -> NormalizedEvent:
        """Convert a provider-specific API response into AgentXray's
        normalized event fields (tokens_in, tokens_out, reasoning_tokens,
        provider, model)."""
        pass

    @abstractmethod
    def estimate_cost(
        self,
        model: str,
        tokens_in: int,
        tokens_out: int,
        reasoning_tokens: Optional[int],
        db_conn: Any = None,
        timestamp: int = 0
    ) -> float:
        """Delegates to Phase 5's cost_calculator by default, but
        allows a plugin to override if a provider has non-standard
        pricing structure (e.g. tiered pricing, free tier)."""
        pass
