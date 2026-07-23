import json
from typing import AsyncIterator
from plugins.interfaces.exporter import Exporter, FullSessionExport

class JSONExporter(Exporter):
    format_name = "json"
    content_type = "application/json"

    async def export(self, session_data: FullSessionExport) -> AsyncIterator[bytes]:
        """Streamed JSON export of all session data."""
        # Yield opening envelope and summary
        envelope = {
            "session_id": session_data.session_id,
            "exported_at": session_data.exported_at,
            "summary": session_data.summary
        }
        envelope_str = json.dumps(envelope)[:-1]  # Strip trailing '}'
        yield envelope_str.encode("utf-8")

        # Yield events array
        yield ',"events":['.encode("utf-8")
        for i, event in enumerate(session_data.events):
            chunk = ""
            if i > 0:
                chunk += ","
            chunk += json.dumps(event)
            yield chunk.encode("utf-8")
        yield ']'.encode("utf-8")

        # Yield file_relevance array
        yield ',"file_relevance":['.encode("utf-8")
        for i, relevance in enumerate(session_data.file_relevance):
            chunk = ""
            if i > 0:
                chunk += ","
            chunk += json.dumps(relevance)
            yield chunk.encode("utf-8")
        yield ']'.encode("utf-8")

        # Yield bookmarks array
        yield ',"bookmarks":['.encode("utf-8")
        for i, bookmark in enumerate(session_data.bookmarks):
            chunk = ""
            if i > 0:
                chunk += ","
            chunk += json.dumps(bookmark)
            yield chunk.encode("utf-8")
        yield ']}'.encode("utf-8")
