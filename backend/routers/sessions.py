from fastapi import APIRouter, Depends, Query
from typing import List, Optional
from db import StorageBackend, get_repository
from models.sessions import SessionSummary, FileRelevanceOut, SessionDetail
from models.events import EventOut

router = APIRouter(prefix="/sessions", tags=["sessions"])

@router.get("", response_model=List[SessionSummary])
def get_sessions(
    limit: int = Query(default=50, ge=0),
    offset: int = Query(default=0, ge=0),
    provider: Optional[str] = Query(default=None, description="Filter sessions by provider"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns a list of all sessions with basic summary statistics, ordered by start time descending.
    """
    return repo.list_sessions(limit=limit, offset=offset, provider=provider)


@router.get("/{session_id}/timeline", response_model=List[EventOut])
def get_session_timeline(
    session_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns an ordered timeline of events for a specific session.
    Raises 404 SessionNotFoundError if the session does not exist.
    """
    return repo.get_session_timeline(session_id)


@router.get("/{session_id}/files", response_model=List[FileRelevanceOut])
def get_session_files(
    session_id: str,
    sort_by: str = Query(default="tokens_cost"),
    order: str = Query(default="desc"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns file relevance records for the given session.
    Supports sorting by 'tokens_cost' or 'relevance_score' in 'asc' or 'desc' order.
    """
    return repo.get_session_files(session_id, sort_by=sort_by, order=order)


@router.get("/{session_id}/summary", response_model=SessionDetail)
def get_session_summary(
    session_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns aggregated metrics and top wasted files for a session.
    """
    return repo.get_session_summary(session_id)


@router.get("/{session_id}/visualizations/{plugin_name}")
def get_session_visualization(
    session_id: str,
    plugin_name: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Passthrough endpoint for visualization plugins.
    """
    from fastapi import HTTPException
    from plugins.registry import plugin_registry
    from db.sqlite_backend import SessionNotFoundError

    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    plugin = plugin_registry.visualizations.get(plugin_name)
    if not plugin:
        raise HTTPException(
            status_code=404,
            detail=f"Visualization plugin '{plugin_name}' not found."
        )

    try:
        return plugin.compute_data(session_id, repo=repo)
    except Exception as e:
        raise HTTPException(
            status_code=500,
            detail=f"Visualization plugin '{plugin_name}' failed: {e}"
        )

