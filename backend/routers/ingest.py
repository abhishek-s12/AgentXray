from fastapi import APIRouter, Depends, HTTPException, Body
from typing import Any
from pydantic import ValidationError
from auth import require_ingest_token
from db import StorageBackend, get_repository
from services.ingestion import parse_events_payload, parse_file_relevance_payload, IngestSessionEnd
from services.broadcaster import broadcaster

router = APIRouter(prefix="/ingest", tags=["ingest"], dependencies=[Depends(require_ingest_token)])

@router.post("/events")
async def ingest_events(
    payload: Any = Body(...),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Ingests a single event or a batch of events idempotently.
    Validates formatting and rejects the whole batch with a 400 if validation fails.
    """
    try:
        events = parse_events_payload(payload)
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=f"Validation error: {e}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    # Convert models to dictionaries
    events_dicts = [e.model_dump() for e in events]
    result = repo.insert_events_batch(events_dicts)

    # Broadcast accepted events
    for e in events:
        if e.id in result["accepted"]:
            await broadcaster.broadcast(
                e.session_id,
                {"type": "event", "data": e.model_dump()}
            )

    return result


@router.post("/file-relevance")
async def ingest_file_relevance(
    payload: Any = Body(...),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Ingests file relevance records idempotently.
    Rejects the whole batch with a 400 if validation fails.
    """
    try:
        rows = parse_file_relevance_payload(payload)
    except ValidationError as e:
        raise HTTPException(status_code=400, detail=f"Validation error: {e}")
    except Exception as e:
        raise HTTPException(status_code=400, detail=str(e))

    rows_dicts = [r.model_dump() for r in rows]
    result = repo.insert_file_relevance_batch(rows_dicts)

    # Broadcast accepted rows
    for r in rows:
        if r.id in result["accepted"]:
            await broadcaster.broadcast(
                r.session_id,
                {"type": "file_relevance", "data": r.model_dump()}
            )

    return result


@router.post("/session-end")
async def ingest_session_end(
    payload: IngestSessionEnd,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Marks a session as finished.
    """
    repo.end_session(payload.session_id, payload.ended_at)

    # Broadcast session ended notification
    await broadcaster.broadcast(
        payload.session_id,
        {
            "type": "session_ended",
            "data": {"ended_at": payload.ended_at}
        }
    )

    return {"status": "ok"}
