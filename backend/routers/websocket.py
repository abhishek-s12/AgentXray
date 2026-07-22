import json
from typing import Optional
from fastapi import APIRouter, WebSocket, WebSocketDisconnect, Depends, Query
from auth import require_ws_token
from db import StorageBackend, get_repository
from services.broadcaster import broadcaster

router = APIRouter(tags=["websocket"])

@router.websocket("/ws/sessions/{session_id}")
async def websocket_endpoint(
    websocket: WebSocket,
    session_id: str,
    token: Optional[str] = Query(None),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Subscribes a client to live updates for a given session.
    First performs token authorization, then pushes historical backlog,
    and maintains the connection to stream incoming events.
    """
    try:
        require_ws_token(token)
    except Exception:
        # Handshake authorization failure - reject connection cleanly
        await websocket.accept()
        await websocket.close(code=4001, reason="Unauthorized: Invalid token")
        return

    # Add subscription to the global broadcaster
    await broadcaster.connect(session_id, websocket)

    try:
        # Fetch existing events and relevance records for this session (backlog)
        events = []
        relevance = []
        if repo.session_exists(session_id):
            # Fallback to get_session_timeline if no raw helper is present
            events = repo.get_session_timeline(session_id)
            relevance = repo.get_session_file_relevance_raw(session_id)

        backlog_events = []
        for e in events:
            meta = e.get("metadata") or {}
            if isinstance(meta, str):
                try:
                    meta = json.loads(meta)
                except Exception:
                    meta = {}
            backlog_events.append({
                "id": e["id"],
                "session_id": session_id,
                "parent_id": e.get("parent_id"),
                "type": e["type"],
                "timestamp": e["timestamp"],
                "duration_ms": e.get("duration_ms"),
                "tokens_in": e.get("tokens_in"),
                "tokens_out": e.get("tokens_out"),
                "metadata": meta
            })

        backlog_relevance = []
        for r in relevance:
            backlog_relevance.append({
                "id": r["id"],
                "session_id": session_id,
                "event_id": r["event_id"],
                "file_path": r["file_path"],
                "tokens_cost": r["tokens_cost"],
                "symbol_overlap_score": r["symbol_overlap_score"],
                "embedding_similarity_score": r["embedding_similarity_score"],
                "relevance_score": r["relevance_score"],
                "is_wasted": bool(r["is_wasted"])
            })

        # Send historical backlog to the client
        await websocket.send_json({
            "type": "backlog",
            "data": {
                "events": backlog_events,
                "file_relevance": backlog_relevance
            }
        })

        # Keep connection open to listen for client disconnects
        while True:
            # We don't expect messages from client, but must read to detect disconnects
            await websocket.receive_text()
    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        # Remove connection from broadcaster
        await broadcaster.disconnect(session_id, websocket)
