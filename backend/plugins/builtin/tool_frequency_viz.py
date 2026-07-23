from typing import Any
from plugins.interfaces.visualization import VisualizationPlugin

class ToolFrequencyViz(VisualizationPlugin):
    name = "tool_frequency"
    applies_to = "findings"

    def compute_data(self, session_id: str, repo: Any = None) -> dict:
        """Computes tool call frequency in a session."""
        if repo is None:
            return {}

        events = repo.get_session_events(session_id)
        freq = {}
        for e in events:
            if e.get("type") == "ToolStarted":
                meta = e.get("metadata", {}) or {}
                tool_name = meta.get("tool_name") or meta.get("name") or "unknown"
                freq[tool_name] = freq.get(tool_name, 0) + 1

        labels = sorted(freq.keys())
        data = [freq[l] for l in labels]

        return {
            "labels": labels,
            "datasets": [
                {
                    "label": "Tool Call Frequency",
                    "data": data
                }
            ]
        }
