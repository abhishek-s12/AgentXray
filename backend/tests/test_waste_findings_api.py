"""
Tests for Waste Findings API endpoints (Phase 4)

Covers:
- GET /sessions/{id}/waste-findings: 404 for unknown session
- GET /sessions/{id}/waste-findings: returns findings (and caches them)
- GET /sessions/{id}/waste-findings: returns cache if fresh (computed_at >= last_event_at)
- GET /sessions/{id}/waste-findings: recomputes if stale (computed_at < last_event_at)
- POST /sessions/{id}/waste-findings/recompute: always recomputes regardless of cache state
"""
import json
import sqlite3
import time
import pytest


def _seed_waste_session(conn, session_id):
    """Inserts minimal event data for waste detection to work on."""
    exists = conn.execute(
        "SELECT 1 FROM events WHERE session_id = ? LIMIT 1;", (session_id,)
    ).fetchone()
    if exists:
        return

    # Events: 3 reads of same file → repeated_file_reads fires
    conn.executemany(
        """
        INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
        VALUES (?, ?, NULL, ?, ?, NULL, NULL, NULL, ?);
        """,
        [
            (f"{session_id}-e1", session_id, "PromptStarted", 1000, '{"prompt": "go"}'),
            (f"{session_id}-e2", session_id, "FileRead", 2000, '{"file_path": "src/model.py"}'),
            (f"{session_id}-e3", session_id, "FileRead", 3000, '{"file_path": "src/model.py"}'),
            (f"{session_id}-e4", session_id, "FileRead", 4000, '{"file_path": "src/model.py"}'),
            (f"{session_id}-e5", session_id, "ResponseFinished", 5000, '{}'),
        ],
    )
    conn.commit()


def test_waste_findings_404_for_unknown_session(client):
    response = client.get("/sessions/nonexistent-waste-sess/waste-findings")
    assert response.status_code == 404


def test_waste_findings_recompute_404_for_unknown_session(client):
    response = client.post("/sessions/nonexistent-waste-sess/waste-findings/recompute")
    assert response.status_code == 404


def test_waste_findings_returns_findings_and_caches(client, test_db):
    """First call computes findings, second call hits the cache."""
    session_id = "waste-test-fresh"
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        _seed_waste_session(conn, session_id)
    finally:
        conn.close()

    # First call — should compute and cache
    resp1 = client.get(f"/sessions/{session_id}/waste-findings")
    assert resp1.status_code == 200
    findings1 = resp1.json()
    # The 3 repeated reads should fire
    assert isinstance(findings1, list)
    rule_ids = [f["rule_id"] for f in findings1]
    assert "repeated_file_reads" in rule_ids

    # Second call — should be a cache hit (same findings)
    resp2 = client.get(f"/sessions/{session_id}/waste-findings")
    assert resp2.status_code == 200
    findings2 = resp2.json()
    assert len(findings2) == len(findings1)


def test_waste_findings_recomputes_when_stale(client, test_db):
    """
    If computed_at < last_event_at, the GET endpoint recomputes findings.
    We simulate staleness by injecting a cache row with a very old computed_at.
    """
    session_id = "waste-test-stale"
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        _seed_waste_session(conn, session_id)

        # Inject an artificial stale cache row (computed_at = 0 → always stale)
        conn.execute(
            """
            INSERT INTO waste_findings
                (id, session_id, rule_id, severity, title, description,
                 related_event_ids, estimated_wasted_tokens, suggestion, computed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                "stale-finding-id", session_id, "dummy_rule", "low",
                "Old Finding", "Stale cached finding",
                "[]", 0, "Do something", 0,  # computed_at = 0 → epoch, definitely stale
            ),
        )
        conn.commit()
    finally:
        conn.close()

    resp = client.get(f"/sessions/{session_id}/waste-findings")
    assert resp.status_code == 200
    findings = resp.json()
    # The stale dummy_rule finding should be gone; fresh rules should be present
    rule_ids = [f["rule_id"] for f in findings]
    assert "dummy_rule" not in rule_ids
    assert "repeated_file_reads" in rule_ids


def test_waste_findings_cache_hit_when_fresh(client, test_db):
    """
    If computed_at >= last_event_at, the GET endpoint returns cached findings unchanged.
    We inject a fresh cache row (computed_at far in the future).
    """
    session_id = "waste-test-cache-hit"
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        _seed_waste_session(conn, session_id)

        # Inject a cache row with computed_at far in the future
        future_ts = int(time.time() * 1000) + 999_999_999
        conn.execute(
            """
            INSERT INTO waste_findings
                (id, session_id, rule_id, severity, title, description,
                 related_event_ids, estimated_wasted_tokens, suggestion, computed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                "fresh-finding-id", session_id, "cached_rule", "high",
                "Cached Finding", "This should be returned from cache.",
                '["e1"]', 100, "Use cache", future_ts,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    resp = client.get(f"/sessions/{session_id}/waste-findings")
    assert resp.status_code == 200
    findings = resp.json()
    # Should return the cached row without recomputing
    rule_ids = [f["rule_id"] for f in findings]
    assert "cached_rule" in rule_ids


def test_waste_findings_recompute_always_recomputes(client, test_db):
    """
    POST /recompute ignores cache state and always recomputes findings,
    even if the cache is nominally fresh.
    """
    session_id = "waste-test-recompute"
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        _seed_waste_session(conn, session_id)

        # Inject a "fresh" cache row with a marker rule_id
        future_ts = int(time.time() * 1000) + 999_999_999
        conn.execute(
            """
            INSERT INTO waste_findings
                (id, session_id, rule_id, severity, title, description,
                 related_event_ids, estimated_wasted_tokens, suggestion, computed_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            (
                "recompute-marker", session_id, "marker_rule", "low",
                "Marker", "Should be replaced by recompute.",
                "[]", 0, "N/A", future_ts,
            ),
        )
        conn.commit()
    finally:
        conn.close()

    resp = client.post(f"/sessions/{session_id}/waste-findings/recompute")
    assert resp.status_code == 200
    findings = resp.json()
    # marker_rule should be gone; actual rules should be present
    rule_ids = [f["rule_id"] for f in findings]
    assert "marker_rule" not in rule_ids
    assert "repeated_file_reads" in rule_ids


def test_waste_findings_sorted_by_severity(client, test_db):
    """Findings should be sorted high → medium → low, then by estimated_wasted_tokens desc."""
    session_id = "waste-test-sort"
    conn = sqlite3.connect(test_db)
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        _seed_waste_session(conn, session_id)

        # Add a large unused file row to file_relevance to trigger unused_large_file (high severity)
        conn.execute(
            """
            INSERT INTO file_relevance
                (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            ("sort-fr-1", session_id, f"{session_id}-e2", "src/model.py", 5000, 0.0, 0.01, 0.01, 1),
        )
        conn.commit()
    finally:
        conn.close()

    resp = client.post(f"/sessions/{session_id}/waste-findings/recompute")
    assert resp.status_code == 200
    findings = resp.json()

    severity_weights = {"high": 3, "medium": 2, "low": 1}
    for i in range(len(findings) - 1):
        sw_i = severity_weights.get(findings[i].get("severity", "low"), 0)
        sw_j = severity_weights.get(findings[i + 1].get("severity", "low"), 0)
        assert sw_i >= sw_j, f"Sorting violated: {findings[i]['severity']} before {findings[i+1]['severity']}"
