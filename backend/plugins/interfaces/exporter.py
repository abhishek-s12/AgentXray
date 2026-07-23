from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, AsyncIterator, Dict, List

@dataclass
class FullSessionExport:
    session_id: str
    exported_at: int
    summary: Dict[str, Any]
    events: List[Dict[str, Any]]
    file_relevance: List[Dict[str, Any]]
    bookmarks: List[Dict[str, Any]]

class Exporter(ABC):
    PLUGIN_API_VERSION = "1.0"
    format_name: str              # e.g. "json", "csv"
    content_type: str             # MIME type for the download response

    @abstractmethod
    def export(self, session_data: FullSessionExport) -> AsyncIterator[bytes]:
        """Streamed export, matching Phase 3's streaming requirement."""
        pass
