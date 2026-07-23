import csv
import io
import json
from typing import AsyncIterator
from plugins.interfaces.exporter import Exporter, FullSessionExport

class CSVExporter(Exporter):
    format_name = "csv"
    content_type = "text/csv"

    async def export(self, session_data: FullSessionExport) -> AsyncIterator[bytes]:
        """Streamed CSV export that flattens session events into tabular rows."""
        output = io.StringIO()
        writer = csv.writer(output)

        # Write header
        writer.writerow([
            "id", "session_id", "parent_id", "type", "timestamp",
            "duration_ms", "tokens_in", "tokens_out", "provider", "model", "reasoning_tokens", "metadata"
        ])
        yield output.getvalue().encode("utf-8")
        output.seek(0)
        output.truncate(0)

        # Write events
        for event in session_data.events:
            metadata_str = ""
            if "metadata" in event and event["metadata"]:
                try:
                    # In case metadata is a dict or a string representation of a dict
                    if isinstance(event["metadata"], dict):
                        metadata_str = json.dumps(event["metadata"])
                    else:
                        metadata_str = str(event["metadata"])
                except Exception:
                    metadata_str = str(event["metadata"])

            writer.writerow([
                event.get("id"),
                event.get("session_id"),
                event.get("parent_id"),
                event.get("type"),
                event.get("timestamp"),
                event.get("duration_ms"),
                event.get("tokens_in"),
                event.get("tokens_out"),
                event.get("provider"),
                event.get("model"),
                event.get("reasoning_tokens"),
                metadata_str
            ])
            yield output.getvalue().encode("utf-8")
            output.seek(0)
            output.truncate(0)
