import pytest

def test_replay_endpoint_basics(client):
    # Test valid session
    response = client.get("/sessions/session-1/replay")
    assert response.status_code == 200
    data = response.json()
    assert "events" in data
    assert "next_cursor" in data
    events = data["events"]
    assert len(events) == 4
    
    # Assert sorted order
    assert events[0]["id"] == "evt-1-1"
    assert events[1]["id"] == "evt-1-2"
    assert events[2]["id"] == "evt-1-3"
    assert events[3]["id"] == "evt-1-4"
    
    # Check cumulative math
    assert events[0]["cumulative_tokens_in"] == 500
    assert events[0]["cumulative_tokens_out"] == 0
    assert events[0]["cumulative_wasted_pct"] == 0.0

    # evt-1-2 cost=2000, not wasted
    assert events[1]["cumulative_wasted_pct"] == 0.0

    # evt-1-3 cost=8000, wasted=True -> total relevance cost=10000, wasted=8000 -> 80%
    assert events[2]["cumulative_wasted_pct"] == 80.0
    
    assert events[3]["cumulative_tokens_in"] == 500
    assert events[3]["cumulative_tokens_out"] == 150
    assert events[3]["cumulative_wasted_pct"] == 80.0


def test_replay_pagination_scroll(client):
    # Retrieve page 1 (limit 2)
    res1 = client.get("/sessions/session-1/replay?limit=2")
    assert res1.status_code == 200
    p1 = res1.json()
    assert len(p1["events"]) == 2
    assert p1["next_cursor"] is not None
    
    # Retrieve page 2 using cursor
    cursor = p1["next_cursor"]
    res2 = client.get(f"/sessions/session-1/replay?limit=2&cursor={cursor}")
    assert res2.status_code == 200
    p2 = res2.json()
    assert len(p2["events"]) == 2
    assert p2["next_cursor"] is None

    # Check for no overlaps or gaps
    all_ids = [e["id"] for e in p1["events"]] + [e["id"] for e in p2["events"]]
    assert len(all_ids) == 4
    assert len(set(all_ids)) == 4


def test_replay_filters(client):
    # Event types filter
    res = client.get("/sessions/session-1/replay?event_types=FileRead")
    assert res.status_code == 200
    events = res.json()["events"]
    assert len(events) == 2
    assert all(e["type"] == "FileRead" for e in events)

    # Unknown event type returns 400
    res_bad = client.get("/sessions/session-1/replay?event_types=UnknownType")
    assert res_bad.status_code == 400
    assert res_bad.json()["error"] == "ValidationError"

    # Time window filter: 1710000000500 to 1710000003000
    res_time = client.get("/sessions/session-1/replay?start_time=1710000000500&end_time=1710000003000")
    assert res_time.status_code == 200
    events_time = res_time.json()["events"]
    # Should include evt-1-2 (1710000001000) and evt-1-3 (1710000002000)
    assert len(events_time) == 2
    assert events_time[0]["id"] == "evt-1-2"
    assert events_time[1]["id"] == "evt-1-3"


def test_replay_404_nonexistent_session(client):
    res = client.get("/sessions/nonexistent-session-id/replay")
    assert res.status_code == 404
    assert res.json()["error"] == "SessionNotFound"
