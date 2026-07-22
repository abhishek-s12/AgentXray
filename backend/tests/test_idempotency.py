import pytest

def test_idempotent_event_ingestion(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    event_data = {
        "events": [
            {
                "id": "evt-dup-1",
                "session_id": "session-dup-test",
                "parent_id": None,
                "type": "PromptStarted",
                "timestamp": 1710000000000,
                "metadata": {"prompt": "testing idempotency"}
            }
        ]
    }

    # First ingest call
    response1 = client.post("/ingest/events", json=event_data, headers=headers)
    assert response1.status_code == 200
    data1 = response1.json()
    assert "evt-dup-1" in data1["accepted"]
    assert "evt-dup-1" not in data1["duplicates"]

    # Second identical ingest call
    response2 = client.post("/ingest/events", json=event_data, headers=headers)
    assert response2.status_code == 200
    data2 = response2.json()
    assert "evt-dup-1" not in data2["accepted"]
    assert "evt-dup-1" in data2["duplicates"]


def test_idempotent_file_relevance_ingestion(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    
    # We need to ingest the FileRead event first due to foreign key constraints on events(id)
    event_payload = {
        "events": [
            {
                "id": "evt-fileread-1",
                "session_id": "session-dup-test",
                "type": "FileRead",
                "timestamp": 1710000001000
            }
        ]
    }
    client.post("/ingest/events", json=event_payload, headers=headers)

    relevance_data = {
        "rows": [
            {
                "id": "rel-dup-1",
                "session_id": "session-dup-test",
                "event_id": "evt-fileread-1",
                "file_path": "src/idempotent.py",
                "tokens_cost": 500,
                "symbol_overlap_score": 0.5,
                "embedding_similarity_score": 0.5,
                "relevance_score": 0.5,
                "is_wasted": False
            }
        ]
    }

    # First relevance insert
    res1 = client.post("/ingest/file-relevance", json=relevance_data, headers=headers)
    assert res1.status_code == 200
    data1 = res1.json()
    assert "rel-dup-1" in data1["accepted"]
    assert "rel-dup-1" not in data1["duplicates"]

    # Second relevance insert
    res2 = client.post("/ingest/file-relevance", json=relevance_data, headers=headers)
    assert res2.status_code == 200
    data2 = res2.json()
    assert "rel-dup-1" not in data2["accepted"]
    assert "rel-dup-1" in data2["duplicates"]
