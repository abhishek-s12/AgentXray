import uuid
import time
from fastapi import APIRouter, Depends, HTTPException, Response
from typing import List, Optional
from pydantic import BaseModel, Field
from db import StorageBackend, get_repository, SessionNotFoundError

router = APIRouter(tags=["bookmarks"])

class BookmarkCreate(BaseModel):
    event_id: str
    note: str

class BookmarkOut(BaseModel):
    id: str
    session_id: str
    event_id: str
    note: str
    created_at: int

@router.post("/sessions/{session_id}/bookmarks", response_model=BookmarkOut, status_code=201)
def create_bookmark(
    session_id: str,
    payload: BookmarkCreate,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Creates a new bookmark for a specific event in a session.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    # Validate note is non-empty and length <= 1000
    cleaned_note = payload.note.strip()
    if not cleaned_note:
        raise HTTPException(status_code=400, detail="Bookmark note must not be empty.")
    if len(cleaned_note) > 1000:
        raise HTTPException(status_code=400, detail="Bookmark note length exceeds 1000 characters limit.")

    # Validate event belongs to the session (prevents cross-session bookmarks via stale event_id)
    if not repo.event_belongs_to_session(payload.event_id, session_id):
        raise HTTPException(
            status_code=404, 
            detail=f"Event '{payload.event_id}' not found in session '{session_id}'."
        )

    bookmark_id = str(uuid.uuid4())
    created_at = int(time.time() * 1000)
    
    try:
        return repo.add_bookmark(
            bookmark_id=bookmark_id,
            session_id=session_id,
            event_id=payload.event_id,
            note=cleaned_note,
            created_at=created_at
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to save bookmark: {e}")


@router.get("/sessions/{session_id}/bookmarks", response_model=List[BookmarkOut])
def get_session_bookmarks(
    session_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Returns all bookmarks for a given session, ordered by created_at.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    try:
        return repo.get_bookmarks(session_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to query bookmarks: {e}")


@router.delete("/bookmarks/{bookmark_id}", status_code=204)
def delete_bookmark(
    bookmark_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Deletes a bookmark by ID.
    """
    try:
        deleted = repo.delete_bookmark(bookmark_id)
        if not deleted:
            raise HTTPException(status_code=404, detail=f"Bookmark '{bookmark_id}' not found.")
        return Response(status_code=204)
    except HTTPException:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to delete bookmark: {e}")
