import json
import pytest

def test_export_endpoint_unsupported_format(client):
    res = client.get("/sessions/session-1/export?format=pdf")
    assert res.status_code == 400
    assert res.json()["error"] == "ValidationError"



def test_export_endpoint_missing_session(client):
    res = client.get("/sessions/nonexistent-session/export")
    assert res.status_code == 404
    assert res.json()["error"] == "SessionNotFound"


def test_export_endpoint_success_stream(client):
    # Fetch session export (default format=json)
    res = client.get("/sessions/session-1/export")
    assert res.status_code == 200
    assert res.headers["Content-Disposition"] == 'attachment; filename="agentxray-session-1.json"'
    
    # Assert it was streamed incrementally via iter_content
    chunks = []
    for chunk in res.iter_bytes(chunk_size=1024):
        chunks.append(chunk)
        
    assert len(chunks) > 0
    full_json = b"".join(chunks).decode("utf-8")
    data = json.loads(full_json)

    # Verify structured content
    assert data["session_id"] == "session-1"
    assert "exported_at" in data
    assert "summary" in data
    assert len(data["events"]) == 4
    assert len(data["file_relevance"]) == 2
    assert "bookmarks" in data
    
    # Check fields of summary
    summary = data["summary"]
    assert summary["session_id"] == "session-1"
    assert summary["total_tokens"] == 650
    assert summary["wasted_context_pct"] == 80.0
