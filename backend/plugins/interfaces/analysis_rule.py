from abc import ABC, abstractmethod
from typing import Any, Dict, List, Literal

class WasteDetectorRule(ABC):
    PLUGIN_API_VERSION = "1.0"
    rule_id: str
    default_severity: Literal["low", "medium", "high"]

    @abstractmethod
    def evaluate(
        self,
        events: List[Dict[str, Any]],
        file_relevance: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """Pure function: same inputs always produce same findings."""
        pass
