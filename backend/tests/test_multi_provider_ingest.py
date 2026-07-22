import pytest

def test_ingest_multi_provider_defaults(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    # No provider specified -> should default to anthropic
    payload = {
        "events": [
            {
                "id": "evt-prov-1",
                "session_id": "session-prov-test",
                "type": "PromptStarted",
                "timestamp": 1710000000000
            }
        ]
    }
    res = client.post("/ingest/events", json=payload, headers=headers)
    assert res.status_code == 200
    assert "evt-prov-1" in res.json()["accepted"]

    # Retrieve timeline and check
    timeline_res = client.get("/sessions/session-prov-test/timeline")
    assert timeline_res.status_code == 200
    events = timeline_res.json()
    assert len(events) == 1
    assert events[0]["provider"] == "anthropic"

def test_ingest_unknown_provider_fallback(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    # Unknown provider -> maps to 'custom' and original stored in metadata
    payload = {
        "events": [
            {
                "id": "evt-prov-2",
                "session_id": "session-prov-test-2",
                "type": "PromptStarted",
                "timestamp": 1710000000000,
                "provider": "super-ai-provider",
                "model": "super-model"
            }
        ]
    }
    res = client.post("/ingest/events", json=payload, headers=headers)
    assert res.status_code == 200

    # Retrieve timeline and check
    timeline_res = client.get("/sessions/session-prov-test-2/timeline")
    assert timeline_res.status_code == 200
    events = timeline_res.json()
    assert len(events) == 1
    assert events[0]["provider"] == "custom"
    assert events[0]["model"] == "super-model"
    assert events[0]["metadata"]["original_provider"] == "super-ai-provider"

def test_ingest_reasoning_tokens_any_provider(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    # reasoning_tokens accepted for any provider
    payload = {
        "events": [
            {
                "id": "evt-prov-3",
                "session_id": "session-prov-test-3",
                "type": "ResponseFinished",
                "timestamp": 1710000000000,
                "provider": "gemini",
                "model": "gemini-3-pro",
                "tokens_in": 100,
                "tokens_out": 200,
                "reasoning_tokens": 50
            }
        ]
    }
    res = client.post("/ingest/events", json=payload, headers=headers)
    assert res.status_code == 200

    # Retrieve timeline and check
    timeline_res = client.get("/sessions/session-prov-test-3/timeline")
    assert timeline_res.status_code == 200
    events = timeline_res.json()
    assert len(events) == 1
    assert events[0]["provider"] == "gemini"
    assert events[0]["model"] == "gemini-3-pro"
    assert events[0]["reasoning_tokens"] == 50
