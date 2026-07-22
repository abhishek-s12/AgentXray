import pytest

def test_compare_ids_validation(client):
    # 1 ID provided -> 400 Bad Request
    res1 = client.get("/sessions/compare?ids=session-1")
    assert res1.status_code == 400
    assert res1.json()["error"] == "ValidationError"

    # 3 IDs provided -> 400 Bad Request
    res3 = client.get("/sessions/compare?ids=session-1,session-2,session-3")
    assert res3.status_code == 400
    assert res3.json()["error"] == "ValidationError"


def test_compare_missing_session(client):
    res = client.get("/sessions/compare?ids=session-1,nonexistent-session")
    assert res.status_code == 404
    assert res.json()["error"] == "SessionNotFound"


def test_compare_success_stats_and_overlap(client):
    res = client.get("/sessions/compare?ids=session-1,session-2")
    assert res.status_code == 200
    
    data = res.json()
    assert "sessions" in data
    assert "file_overlap" in data
    assert "deltas" in data
    
    # 2 sessions compared
    sessions = data["sessions"]
    assert len(sessions) == 2
    
    s1 = sessions[0]
    s2 = sessions[1]
    
    assert s1["session_id"] == "session-1"
    assert s1["total_tokens"] == 650
    assert s1["wasted_context_pct"] == 80.0
    assert s1["estimated_cost_usd"] == 0.00375
    assert s1["file_count"] == 2
    assert s1["duration_ms"] == 5000

    assert s2["session_id"] == "session-2"
    assert s2["total_tokens"] == 1300
    assert s2["wasted_context_pct"] == 75.0
    assert s2["estimated_cost_usd"] == 0.0075
    assert s2["file_count"] == 2
    assert s2["duration_ms"] == 6000

    # Overlap assertions
    overlap = data["file_overlap"]
    assert overlap["shared_files"] == []
    assert overlap["only_in_first"] == ["src/main.py", "src/utils.py"]
    assert overlap["only_in_second"] == ["README.md", "tests/test.py"] # Sorted alphabetically

    # Deltas assertions: s2 - s1
    deltas = data["deltas"]
    assert deltas["tokens_diff"] == 650
    assert deltas["cost_diff_usd"] == 0.00375
    assert deltas["wasted_pct_diff"] == -5.0
