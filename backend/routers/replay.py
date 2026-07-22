from fastapi import APIRouter, Depends, HTTPException, Query
from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field
from db import StorageBackend, get_repository, SessionNotFoundError
from services.replay import compute_replay_page

router = APIRouter(prefix="/sessions", tags=["replay"])

class ReplayEventOut(BaseModel):
    id: str
    session_id: str
    parent_id: Optional[str] = None
    type: str
    timestamp: int
    duration_ms: Optional[int] = None
    tokens_in: Optional[int] = None
    tokens_out: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    cumulative_tokens_in: int
    cumulative_tokens_out: int
    cumulative_wasted_pct: float

class ReplayResponse(BaseModel):
    events: List[ReplayEventOut]
    next_cursor: Optional[str] = None

KNOWN_EVENT_TYPES = {"PromptStarted", "PromptFinished", "ToolStarted", "ToolFinished", "FileRead", "ResponseFinished"}

@router.get("/{session_id}/replay", response_model=ReplayResponse)
def get_session_replay(
    session_id: str,
    cursor: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    event_types: Optional[str] = Query(default=None),
    start_time: Optional[int] = Query(default=None),
    end_time: Optional[int] = Query(default=None),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns a filterable, paginated event stream annotated with cumulative stats
    computed dynamically on read.
    """
    parsed_types = None
    if event_types:
        parsed_types = [t.strip() for t in event_types.split(",") if t.strip()]
        for t in parsed_types:
            if t not in KNOWN_EVENT_TYPES:
                raise HTTPException(status_code=400, detail=f"Unknown event type: '{t}'")

    try:
        return compute_replay_page(
            session_id=session_id,
            cursor=cursor,
            limit=limit,
            event_types=parsed_types,
            start_time=start_time,
            end_time=end_time,
            repo=repo
        )
    except KeyError as e:
        raise SessionNotFoundError(session_id)
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal database error: {e}")
