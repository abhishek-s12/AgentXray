import json
import pytest
from plugins.registry import plugin_registry
from plugins.interfaces.exporter import FullSessionExport

@pytest.mark.anyio
async def test_json_exporter_contract():
    exporter = plugin_registry.exporters.get("json")
    assert exporter is not None
    assert exporter.format_name == "json"
    assert exporter.content_type == "application/json"

    session_data = FullSessionExport(
        session_id="session-test",
        exported_at=123456789,
        summary={"session_id": "session-test", "total_tokens": 100, "wasted_context_pct": 50.0},
        events=[{"id": "e1", "type": "FileRead", "timestamp": 1000}],
        file_relevance=[{"id": "fr1", "file_path": "a.py", "relevance_score": 0.9}],
        bookmarks=[{"id": "bm1", "note": "test note"}]
    )

    chunks = []
    async for chunk in exporter.export(session_data):
        chunks.append(chunk)

    full_output = b"".join(chunks).decode("utf-8")
    data = json.loads(full_output)

    assert data["session_id"] == "session-test"
    assert data["exported_at"] == 123456789
    assert data["summary"]["total_tokens"] == 100
    assert len(data["events"]) == 1
    assert len(data["file_relevance"]) == 1
    assert len(data["bookmarks"]) == 1

@pytest.mark.anyio
async def test_csv_exporter_contract():
    exporter = plugin_registry.exporters.get("csv")
    assert exporter is not None
    assert exporter.format_name == "csv"
    assert exporter.content_type == "text/csv"

    session_data = FullSessionExport(
        session_id="session-test",
        exported_at=123456789,
        summary={"session_id": "session-test", "total_tokens": 100},
        events=[
            {
                "id": "e1",
                "session_id": "session-test",
                "parent_id": None,
                "type": "FileRead",
                "timestamp": 1000,
                "duration_ms": 50,
                "tokens_in": 100,
                "tokens_out": 200,
                "provider": "openai",
                "model": "gpt-5",
                "reasoning_tokens": 50,
                "metadata": {"path": "a.py"}
            }
        ],
        file_relevance=[],
        bookmarks=[]
    )

    chunks = []
    async for chunk in exporter.export(session_data):
        chunks.append(chunk)

    full_output = b"".join(chunks).decode("utf-8")
    lines = full_output.strip().split("\r\n")
    assert len(lines) == 2  # Header + 1 event
    
    headers = lines[0].split(",")
    assert "id" in headers
    assert "session_id" in headers
    assert "type" in headers
    
    values = lines[1].split(",")
    assert "e1" in values
    assert "FileRead" in values
    assert "openai" in values
