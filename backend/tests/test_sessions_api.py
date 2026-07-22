import pytest

def test_health_endpoint(client):
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    assert data["db_connected"] is True


def test_system_info_endpoint(client):
    response = client.get("/system/info")
    assert response.status_code == 200
    data = response.json()
    assert data["storage_backend"] in ("sqlite", "postgres")
    assert "version" in data



def test_get_sessions(client):
    # Test all list sessions
    response = client.get("/sessions")
    assert response.status_code == 200
    sessions = response.json()
    assert len(sessions) >= 2

    # Check fields in the first session
    session_1 = next((s for s in sessions if s["session_id"] == "session-1"), None)
    assert session_1 is not None
    assert session_1["started_at"] == 1710000000000
    assert session_1["ended_at"] == 1710000005000
    assert session_1["total_tokens_in"] == 500
    assert session_1["total_tokens_out"] == 150
    assert session_1["file_count"] == 2
    # total cost = 10000, wasted = 8000 -> 80%
    assert session_1["wasted_context_pct"] == 80.0
    # price input: 3.00/M, output: 15.00/M
    # cost = (500 / 1000000 * 3.00) + (150 / 1000000 * 15.00) = 0.0015 + 0.00225 = 0.00375
    assert session_1["estimated_cost_usd"] == 0.00375

    # Check fields in the second session
    session_2 = next((s for s in sessions if s["session_id"] == "session-2"), None)
    assert session_2 is not None
    assert session_2["started_at"] == 1720000000000
    assert session_2["ended_at"] == 1720000006000
    assert session_2["total_tokens_in"] == 1000
    assert session_2["total_tokens_out"] == 300
    assert session_2["file_count"] == 2
    # total cost = 20000, wasted = 15000 -> 75%
    assert session_2["wasted_context_pct"] == 75.0
    # cost = (1000 / 1000000 * 3.00) + (300 / 1000000 * 15.00) = 0.003 + 0.0045 = 0.0075
    assert session_2["estimated_cost_usd"] == 0.0075


def test_get_sessions_pagination(client):
    # Limit 1
    response = client.get("/sessions?limit=1")
    assert response.status_code == 200
    sessions_limit = response.json()
    assert len(sessions_limit) == 1
    # Ordered by started_at DESC, so session-2 is first
    assert sessions_limit[0]["session_id"] == "session-2"

    # Offset 1
    response = client.get("/sessions?limit=1&offset=1")
    assert response.status_code == 200
    sessions_offset = response.json()
    assert len(sessions_offset) == 1
    assert sessions_offset[0]["session_id"] == "session-1"


def test_get_session_timeline(client):
    # Existent session
    response = client.get("/sessions/session-1/timeline")
    assert response.status_code == 200
    timeline = response.json()
    assert len(timeline) == 4
    # Ordered by timestamp ASC
    assert timeline[0]["type"] == "PromptStarted"
    assert timeline[1]["type"] == "FileRead"
    assert timeline[2]["type"] == "FileRead"
    assert timeline[3]["type"] == "ResponseFinished"

    # Check metadata is decoded as dict
    assert isinstance(timeline[0]["metadata"], dict)
    assert timeline[0]["metadata"]["prompt"] == "hello"

    # Non-existent session
    response = client.get("/sessions/non-existent/timeline")
    assert response.status_code == 404
    data = response.json()
    assert data["error"] == "SessionNotFound"


def test_get_session_files(client):
    # Existent session
    response = client.get("/sessions/session-1/files")
    assert response.status_code == 200
    files = response.json()
    assert len(files) == 2
    # Default sorting: sort_by=tokens_cost, order=desc
    assert files[0]["file_path"] == "src/utils.py"
    assert files[0]["tokens_cost"] == 8000
    assert files[1]["file_path"] == "src/main.py"
    assert files[1]["tokens_cost"] == 2000

    # Custom sorting: sort_by=relevance_score, order=asc
    response = client.get("/sessions/session-1/files?sort_by=relevance_score&order=asc")
    assert response.status_code == 200
    files_sorted = response.json()
    assert files_sorted[0]["file_path"] == "src/utils.py"  # 0.03
    assert files_sorted[1]["file_path"] == "src/main.py"   # 0.77

    # Non-existent session
    response = client.get("/sessions/non-existent/files")
    assert response.status_code == 404


def test_get_session_summary(client):
    # Existent session
    response = client.get("/sessions/session-1/summary")
    assert response.status_code == 200
    summary = response.json()
    assert summary["session_id"] == "session-1"
    assert summary["total_tokens"] == 650  # 500 + 150
    assert summary["total_tokens_wasted"] == 8000
    assert summary["wasted_context_pct"] == 80.0
    assert summary["estimated_cost_usd"] == 0.00375
    
    # Top wasted files (top 5, sorted by cost desc, among is_wasted=True)
    assert len(summary["top_wasted_files"]) == 1
    assert summary["top_wasted_files"][0]["file_path"] == "src/utils.py"
    assert summary["top_wasted_files"][0]["tokens_cost"] == 8000

    # Non-existent session
    response = client.get("/sessions/non-existent/summary")
    assert response.status_code == 404
