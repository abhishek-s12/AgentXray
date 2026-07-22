import pytest

def test_bookmarks_crud_flow(client):
    session_id = "session-1"
    event_id = "evt-1-2"

    # Create bookmark
    payload = {"event_id": event_id, "note": "Interesting file read here."}
    res_create = client.post(f"/sessions/{session_id}/bookmarks", json=payload)
    assert res_create.status_code == 201
    bookmark = res_create.json()
    assert bookmark["session_id"] == session_id
    assert bookmark["event_id"] == event_id
    assert bookmark["note"] == "Interesting file read here."
    assert "id" in bookmark
    
    bookmark_id = bookmark["id"]

    # List bookmarks
    res_list = client.get(f"/sessions/{session_id}/bookmarks")
    assert res_list.status_code == 200
    bookmarks = res_list.json()
    assert len(bookmarks) == 1
    assert bookmarks[0]["id"] == bookmark_id

    # Delete bookmark
    res_del = client.delete(f"/bookmarks/{bookmark_id}")
    assert res_del.status_code == 204

    # List bookmarks after delete
    res_list_post = client.get(f"/sessions/{session_id}/bookmarks")
    assert res_list_post.status_code == 200
    assert len(res_list_post.json()) == 0

    # Delete again -> 404 Not Found
    res_del_404 = client.delete(f"/bookmarks/{bookmark_id}")
    assert res_del_404.status_code == 404


def test_bookmarks_validation(client):
    session_id = "session-1"
    event_id = "evt-1-2"

    # Empty note -> 400 Validation Error
    res_empty = client.post(f"/sessions/{session_id}/bookmarks", json={"event_id": event_id, "note": "   "})
    assert res_empty.status_code == 400
    assert res_empty.json()["error"] == "ValidationError"

    # Long note (>1000 characters) -> 400 Validation Error
    long_note = "a" * 1001
    res_long = client.post(f"/sessions/{session_id}/bookmarks", json={"event_id": event_id, "note": long_note})
    assert res_long.status_code == 400
    assert res_long.json()["error"] == "ValidationError"


def test_bookmarks_cross_session_security(client):
    # Try to add a bookmark under session-2 with an event_id from session-1
    res = client.post("/sessions/session-2/bookmarks", json={
        "event_id": "evt-1-2", # Event belongs to session-1
        "note": "Cross session attempt."
    })
    assert res.status_code == 404 # Stale event_id rejected
