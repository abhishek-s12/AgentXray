"""
Tests for Context API endpoints (Phase 4)

Covers:
- GET /sessions/{id}/context: timeline for a session with context events
- GET /sessions/{id}/context: empty session (no ContextAdded events) → graceful empty response
- GET /sessions/{id}/context/graph: grouped aggregation by item_type
- 404 for unknown session_id on both endpoints
"""
import pytest
import sqlite3


def _insert_event(conn, id_, session_id, type_, ts, metadata="{}"):
    conn.execute(
        """
        INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
        VALUES (?, ?, NULL, ?, ?, NULL, NULL, NULL, ?);
        """,
        (id_, session_id, type_, ts, metadata),
    )


def test_context_timeline_unknown_session(client):
    response = client.get("/sessions/no-such-session-xyz/context")
    assert response.status_code == 404


def test_context_graph_unknown_session(client):
    response = client.get("/sessions/no-such-session-xyz/context/graph")
    assert response.status_code == 404


def test_context_timeline_empty_returns_gracefully(client, test_db):
    """Session with no ContextAdded events should return empty timeline, not error."""
    response = client.get("/sessions/session-1/context")
    assert response.status_code == 200
    data = response.json()
    assert "timeline" in data
    assert "context_size_over_time" in data
    assert "peak_context_tokens" in data
    assert data["timeline"] == []
    assert data["context_size_over_time"] == []
    assert data["peak_context_tokens"] == 0
    assert data["peak_context_at"] is None


def test_context_timeline_with_context_events(client, test_db):
    """Session with ContextAdded/Removed events returns correct timeline."""
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        # Insert a minimal session anchor event if needed
        exists = conn.execute(
            "SELECT 1 FROM events WHERE session_id = 'ctx-session' LIMIT 1;"
        ).fetchone()
        if not exists:
            _insert_event(conn, "ctx-anchor", "ctx-session", "PromptStarted", 500)

        # ContextAdded
        import json
        _insert_event(
            conn, "ctx-add-1", "ctx-session", "ContextAdded", 1000,
            json.dumps({"item_ref": "main.py", "item_type": "file", "tokens": 800, "reason": "lookup"}),
        )
        # ContextRemoved
        _insert_event(
            conn, "ctx-rem-1", "ctx-session", "ContextRemoved", 2000,
            json.dumps({"item_ref": "main.py", "item_type": "file", "tokens_freed": 800, "reason": "evicted_lru"}),
        )
        conn.commit()
    finally:
        conn.close()

    response = client.get("/sessions/ctx-session/context")
    assert response.status_code == 200
    data = response.json()
    assert data["session_id"] == "ctx-session"
    assert len(data["timeline"]) == 1

    entry = data["timeline"][0]
    assert entry["item_ref"] == "main.py"
    assert entry["tokens"] == 800
    assert entry["removed_at"] == 2000
    assert entry["duration_ms"] == 1000
    assert entry["remove_reason"] == "evicted_lru"

    assert data["peak_context_tokens"] == 800
    assert data["peak_context_at"] == 1000


def test_context_graph_returns_aggregation(client, test_db):
    """Context graph endpoint returns grouped by_type aggregation."""
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        exists = conn.execute(
            "SELECT 1 FROM events WHERE session_id = 'graph-session' LIMIT 1;"
        ).fetchone()
        if not exists:
            _insert_event(conn, "g-anchor", "graph-session", "PromptStarted", 100)

        import json
        _insert_event(
            conn, "g-add-1", "graph-session", "ContextAdded", 200,
            json.dumps({"item_ref": "a.py", "item_type": "file", "tokens": 500, "reason": "r"}),
        )
        _insert_event(
            conn, "g-add-2", "graph-session", "ContextAdded", 300,
            json.dumps({"item_ref": "tool-1", "item_type": "tool_output", "tokens": 200, "reason": "t"}),
        )
        conn.commit()
    finally:
        conn.close()

    response = client.get("/sessions/graph-session/context/graph")
    assert response.status_code == 200
    data = response.json()
    assert "by_type" in data
    types = {r["item_type"] for r in data["by_type"]}
    assert "file" in types or "tool_output" in types
