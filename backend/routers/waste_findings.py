import time
from fastapi import APIRouter, Depends
from db import StorageBackend, SessionNotFoundError, get_repository
from services.waste_detector import run_all_rules

router = APIRouter(tags=["waste-findings"])


def _recompute_and_save(session_id: str, repo: StorageBackend) -> list:
    """
    Fetches session data, runs all rules, saves to cache, and returns findings.

    TRADE-OFF NOTE: Waste finding computation is triggered on-read (cache-and-recompute-
    on-stale) rather than a background job scheduler. This is the correct approach at
    Phase 4 scale — the simplicity outweighs the cost. Revisit with a background
    queue if rules become expensive or session volumes grow significantly.
    """
    events = repo.get_session_events(session_id)
    file_relevance_rows = repo.get_session_file_relevance_raw(session_id)
    findings = run_all_rules(session_id, events, file_relevance_rows)
    computed_at = int(time.time() * 1000)
    # Inject session_id into findings before saving
    for f in findings:
        f["session_id"] = session_id
    repo.save_waste_findings(session_id, findings, computed_at)
    return findings


@router.get("/sessions/{session_id}/waste-findings")
def get_waste_findings(session_id: str, repo: StorageBackend = Depends(get_repository)):
    """
    Returns waste findings for a session.

    Cache behaviour:
    - If cached findings exist AND computed_at >= session's last_event_at → return cache.
    - Otherwise (missing or stale) → recompute, cache, then return.

    404 if session does not exist.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    computed_at = repo.get_waste_findings_computed_at(session_id)
    last_event_at = repo.get_session_last_event_at(session_id)

    # Return cache if it is fresh
    if computed_at is not None and last_event_at is not None and computed_at >= last_event_at:
        return repo.get_waste_findings(session_id)

    return _recompute_and_save(session_id, repo)


@router.post("/sessions/{session_id}/waste-findings/recompute")
def recompute_waste_findings(session_id: str, repo: StorageBackend = Depends(get_repository)):
    """
    Forces recomputation of waste findings regardless of cache staleness.
    Useful for testing and for a UI "refresh" button.

    404 if session does not exist.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    return _recompute_and_save(session_id, repo)
