from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from db import StorageBackend, get_repository, SessionNotFoundError
from services.export import stream_session_export

router = APIRouter(prefix="/sessions", tags=["export"])

@router.get("/{session_id}/export")
def export_session(
    session_id: str,
    format: str = Query(default="json"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Exports all session records (metadata, events, file_relevance, bookmarks)
    as a streamed JSON response.
    """
    if format.lower() != "json":
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported export format: '{format}'. Only 'json' is supported in Phase 3."
        )

    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    try:
        generator = stream_session_export(session_id, repo)
        headers = {
            "Content-Disposition": f'attachment; filename="agentxray-{session_id}.json"'
        }
        return StreamingResponse(
            generator,
            media_type="application/json",
            headers=headers
        )
    except KeyError:
        raise SessionNotFoundError(session_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to stream session export: {e}")
