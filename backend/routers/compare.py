from fastapi import APIRouter, Depends, HTTPException, Query
from typing import List, Dict, Any, Optional
from pydantic import BaseModel
from db import StorageBackend, get_repository, SessionNotFoundError
from services.compare import compare_sessions

router = APIRouter(prefix="/sessions", tags=["compare"])

class SessionComparisonStats(BaseModel):
    session_id: str
    total_tokens: int
    wasted_context_pct: float
    estimated_cost_usd: float
    file_count: int
    duration_ms: int
    provider: str
    model: Optional[str] = None

class FileOverlap(BaseModel):
    shared_files: List[str]
    only_in_first: List[str]
    only_in_second: List[str]

class ComparisonDeltas(BaseModel):
    tokens_diff: int
    cost_diff_usd: float
    wasted_pct_diff: float

class ComparisonResponse(BaseModel):
    sessions: List[SessionComparisonStats]
    file_overlap: FileOverlap
    deltas: ComparisonDeltas

@router.get("/compare", response_model=ComparisonResponse)
def get_sessions_compare(
    ids: str = Query(..., description="Comma-separated list of session IDs to compare"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Compares exactly two sessions and returns side-by-side metrics, deltas, and file overlap details.
    """
    id_list = [i.strip() for i in ids.split(",") if i.strip()]
    
    if len(id_list) != 2:
        raise HTTPException(
            status_code=400,
            detail="Comparison requires exactly 2 session IDs. Multi-session comparisons are not supported."
        )

    try:
        return compare_sessions(id_list[0], id_list[1], repo)
    except KeyError as e:
        raise SessionNotFoundError(e.args[0])
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Database comparison failed: {e}")
