import pytest
from fastapi import WebSocketDisconnect

def test_websocket_auth_rejection(client):
    # Connect with invalid token - should disconnect or raise error
    with pytest.raises(Exception):
        with client.websocket_connect("/ws/sessions/ws-sess-auth?token=wrong-token") as ws:
            ws.receive_json()


def test_websocket_backlog_and_broadcast(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    session_id = "ws-flow-session"

    # 1. Ingest initial event (PromptStarted)
    event_data = {
        "events": [
            {
                "id": "evt-ws-1",
                "session_id": session_id,
                "type": "PromptStarted",
                "timestamp": 1710000000000,
                "metadata": {"prompt": "Initial prompt"}
            }
        ]
    }
    client.post("/ingest/events", json=event_data, headers=headers)

    # 2. Connect client WebSocket
    with client.websocket_connect(f"/ws/sessions/{session_id}?token=local-dev-token") as ws:
        # 3. Receive backlog immediately
        backlog_msg = ws.receive_json()
        assert backlog_msg["type"] == "backlog"
        events_backlog = backlog_msg["data"]["events"]
        assert len(events_backlog) == 1
        assert events_backlog[0]["id"] == "evt-ws-1"
        assert events_backlog[0]["metadata"]["prompt"] == "Initial prompt"

        # 4. Ingest next event (FileRead)
        event_data_2 = {
            "events": [
                {
                    "id": "evt-ws-2",
                    "session_id": session_id,
                    "type": "FileRead",
                    "timestamp": 1710000002000
                }
            ]
        }
        client.post("/ingest/events", json=event_data_2, headers=headers)

        # 5. Receive live event broadcast
        broadcast_msg = ws.receive_json()
        assert broadcast_msg["type"] == "event"
        assert broadcast_msg["data"]["id"] == "evt-ws-2"

        # 6. Ingest file relevance
        relevance_data = {
            "rows": [
                {
                    "id": "rel-ws-1",
                    "session_id": session_id,
                    "event_id": "evt-ws-2",
                    "file_path": "src/main.py",
                    "tokens_cost": 1200,
                    "symbol_overlap_score": 0.8,
                    "embedding_similarity_score": 0.7,
                    "relevance_score": 0.75,
                    "is_wasted": False
                }
            ]
        }
        client.post("/ingest/file-relevance", json=relevance_data, headers=headers)

        # 7. Receive live file relevance broadcast
        broadcast_rel = ws.receive_json()
        assert broadcast_rel["type"] == "file_relevance"
        assert broadcast_rel["data"]["id"] == "rel-ws-1"
        assert broadcast_rel["data"]["file_path"] == "src/main.py"


def test_websocket_multi_client_broadcast(client):
    headers = {"Authorization": "Bearer local-dev-token"}
    session_id = "ws-multi-session"

    # Connect client 1 and client 2 concurrently
    with client.websocket_connect(f"/ws/sessions/{session_id}?token=local-dev-token") as ws1:
        with client.websocket_connect(f"/ws/sessions/{session_id}?token=local-dev-token") as ws2:
            # Consume both backlog messages
            backlog1 = ws1.receive_json()
            backlog2 = ws2.receive_json()
            assert backlog1["type"] == "backlog"
            assert backlog2["type"] == "backlog"

            # Ingest live event
            event_data = {
                "events": [
                    {
                        "id": "evt-multi-1",
                        "session_id": session_id,
                        "type": "PromptStarted",
                        "timestamp": 1710000000000
                    }
                ]
            }
            client.post("/ingest/events", json=event_data, headers=headers)

            # Both clients should receive the event
            b1 = ws1.receive_json()
            b2 = ws2.receive_json()
            assert b1["type"] == "event"
            assert b1["data"]["id"] == "evt-multi-1"
            assert b2["type"] == "event"
            assert b2["data"]["id"] == "evt-multi-1"
