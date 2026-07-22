import pytest

def test_ingest_auth_failure(client):
    # Missing token
    response = client.post("/ingest/events", json={"events": []})
    assert response.status_code == 401
    assert response.json()["error"] == "Unauthorized"

    # Invalid token
    response = client.post(
        "/ingest/events",
        json={"events": []},
        headers={"Authorization": "Bearer bad-token"}
    )
    assert response.status_code == 401
    assert response.json()["error"] == "Unauthorized"


def test_ingest_events_validation_failure(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    
    # 1. Invalid timestamp (not 13 digits / millisecond format)
    malformed_timestamp = {
        "events": [
            {
                "id": "evt-val-1",
                "session_id": "session-val-test",
                "type": "PromptStarted",
                "timestamp": 123456789  # 9 digits only
            }
        ]
    }
    res = client.post("/ingest/events", json=malformed_timestamp, headers=headers)
    assert res.status_code == 400
    assert res.json()["error"] == "ValidationError"

    # 2. Invalid event type
    malformed_type = {
        "events": [
            {
                "id": "evt-val-2",
                "session_id": "session-val-test",
                "type": "INVALID_TYPE_ENUM",
                "timestamp": 1710000000000
            }
        ]
    }
    res = client.post("/ingest/events", json=malformed_type, headers=headers)
    assert res.status_code == 400
    assert res.json()["error"] == "ValidationError"

    # 3. Whole batch rejected if any event is malformed
    batch_mixed = {
        "events": [
            {
                "id": "evt-good-1",
                "session_id": "session-batch-test",
                "type": "PromptStarted",
                "timestamp": 1710000000000
            },
            {
                "id": "evt-bad-1",
                "session_id": "session-batch-test",
                "type": "PromptFinished",
                "timestamp": 123456  # Malformed
            }
        ]
    }
    res = client.post("/ingest/events", json=batch_mixed, headers=headers)
    assert res.status_code == 400
    
    # Verify that the good event was NOT written (atomicity)
    # Check timeline for the session
    timeline_res = client.get("/sessions/session-batch-test/timeline")
    # Should either return 404 since session has no events written, or be empty
    assert timeline_res.status_code == 404


def test_session_end_status(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    
    # 1. Ingest an event to start a session
    event_payload = {
        "events": [
            {
                "id": "evt-live-1",
                "session_id": "session-live-test",
                "type": "PromptStarted",
                "timestamp": int(1710000000000)
            }
        ]
    }
    res = client.post("/ingest/events", json=event_payload, headers=headers)
    assert res.status_code == 200

    # 2. Verify it is live on /sessions listing (or fallback staleness checks)
    # Wait, the list sessions returns the started list. Let's inspect it.
    list_res = client.get("/sessions")
    assert list_res.status_code == 200
    sessions = list_res.json()
    sess = next((s for s in sessions if s["session_id"] == "session-live-test"), None)
    assert sess is not None
    # Depending on current time, it might be computed as live or stale, 
    # but let's end it and checkended_at.
    
    # 3. End the session
    end_payload = {
        "session_id": "session-live-test",
        "ended_at": 1710000010000
    }
    end_res = client.post("/ingest/session-end", json=end_payload, headers=headers)
    assert end_res.status_code == 200

    # 4. Check sessions list, ended_at should be set, is_live should be False
    list_res = client.get("/sessions")
    sessions = list_res.json()
    sess = next((s for s in sessions if s["session_id"] == "session-live-test"), None)
    assert sess is not None
    assert sess["ended_at"] == 1710000010000
    assert sess["is_live"] is False
