import json
import time
from typing import Generator

def stream_session_export(session_id: str, repo) -> Generator[str, None, None]:
    """
    Generates a streamed JSON representation of a session.
    By serializing the session metadata, events, file_relevance, and bookmarks incrementally
    and yielding small chunks, we avoid loading tens of thousands of records entirely into
    the application memory. This is critical for scaling to large repositories and long sessions
    as it prevents OOM crashes.
    """
    if not repo.session_exists(session_id):
        raise KeyError(session_id)

    # 1. Fetch summary stats
    summary = repo.get_session_summary(session_id)
    exported_at = int(time.time() * 1000)

    # Yield opening envelope and summary
    envelope = {
        "session_id": session_id,
        "exported_at": exported_at,
        "summary": summary
    }
    envelope_str = json.dumps(envelope)[:-1] # Strip trailing '}' so we can append other fields
    yield envelope_str

    # 2. Stream events array
    yield ',"events":['
    cursor = repo.conn.cursor()
    cursor.execute(
        """
        SELECT id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata
        FROM events
        WHERE session_id = ?
        ORDER BY timestamp ASC, id ASC;
        """,
        (session_id,)
    )
    
    first = True
    while True:
        row = cursor.fetchone()
        if not row:
            break
        
        meta = {}
        if row["metadata"]:
            try:
                meta = json.loads(row["metadata"]) if isinstance(row["metadata"], str) else row["metadata"]
            except Exception:
                pass

        event_dict = {
            "id": row["id"],
            "session_id": row["session_id"],
            "parent_id": row["parent_id"],
            "type": row["type"],
            "timestamp": row["timestamp"],
            "duration_ms": row["duration_ms"],
            "tokens_in": row["tokens_in"],
            "tokens_out": row["tokens_out"],
            "metadata": meta
        }
        
        chunk = ""
        if not first:
            chunk += ","
        else:
            first = False
            
        chunk += json.dumps(event_dict)
        yield chunk
        
    yield "]"

    # 3. Stream file_relevance array
    yield ',"file_relevance":['
    cursor.execute(
        """
        SELECT id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted
        FROM file_relevance
        WHERE session_id = ?;
        """,
        (session_id,)
    )
    
    first = True
    while True:
        row = cursor.fetchone()
        if not row:
            break
            
        relevance_dict = {
            "id": row["id"],
            "session_id": row["session_id"],
            "event_id": row["event_id"],
            "file_path": row["file_path"],
            "tokens_cost": row["tokens_cost"],
            "symbol_overlap_score": row["symbol_overlap_score"],
            "embedding_similarity_score": row["embedding_similarity_score"],
            "relevance_score": row["relevance_score"],
            "is_wasted": bool(row["is_wasted"])
        }
        
        chunk = ""
        if not first:
            chunk += ","
        else:
            first = False
            
        chunk += json.dumps(relevance_dict)
        yield chunk
        
    yield "]"

    # 4. Stream bookmarks array
    yield ',"bookmarks":['
    cursor.execute(
        """
        SELECT id, session_id, event_id, note, created_at
        FROM bookmarks
        WHERE session_id = ?
        ORDER BY created_at ASC;
        """,
        (session_id,)
    )
    
    first = True
    while True:
        row = cursor.fetchone()
        if not row:
            break
            
        bookmark_dict = {
            "id": row["id"],
            "session_id": row["session_id"],
            "event_id": row["event_id"],
            "note": row["note"],
            "created_at": row["created_at"]
        }
        
        chunk = ""
        if not first:
            chunk += ","
        else:
            first = False
            
        chunk += json.dumps(bookmark_dict)
        yield chunk
        
    yield "]}"
