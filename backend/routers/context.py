from fastapi import APIRouter, Depends
from db import StorageBackend, SessionNotFoundError, get_repository
from services.context_engine import build_context_timeline, build_context_graph

router = APIRouter(tags=["context"])


@router.get("/sessions/{session_id}/context")
def get_context_timeline(session_id: str, repo: StorageBackend = Depends(get_repository)):
    """
    Reconstructs the context window timeline for a session from ContextAdded /
    ContextRemoved events. Returns timeline entries, running context size, and
    peak context information.

    Returns 404 if the session does not exist.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    events = repo.get_session_events(session_id)
    return build_context_timeline(session_id, events)


@router.get("/sessions/{session_id}/context/graph")
def get_context_graph(session_id: str, repo: StorageBackend = Depends(get_repository)):
    """
    Returns a simplified aggregation of context items grouped by item_type —
    the "where is my context budget going?" breakdown.

    Returns 404 if the session does not exist.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    events = repo.get_session_events(session_id)
    timeline_data = build_context_timeline(session_id, events)
    return build_context_graph(timeline_data["timeline"])
