from abc import ABC, abstractmethod
from typing import Any, Literal

class VisualizationPlugin(ABC):
    PLUGIN_API_VERSION = "1.0"
    name: str
    applies_to: Literal["timeline", "context", "findings", "compare"]

    @abstractmethod
    def compute_data(self, session_id: str, repo: Any = None) -> dict:
        """Returns arbitrary JSON the frontend can render; the backend
        does not know or care how it's visualized."""
        pass
