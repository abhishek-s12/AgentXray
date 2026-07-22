import base64
import json
from typing import List, Dict, Any, Optional, Tuple

def encode_cursor(timestamp: int, event_id: str) -> str:
    """
    Encodes the cursor as base64(timestamp_ms:event_id).
    """
    raw = f"{timestamp}:{event_id}"
    return base64.b64encode(raw.encode("utf-8")).decode("utf-8")


def decode_cursor(cursor_str: str) -> Tuple[int, str]:
    """
    Decodes the base64 cursor back into (timestamp_ms, event_id).
    """
    try:
        decoded = base64.b64decode(cursor_str.encode("utf-8")).decode("utf-8")
        parts = decoded.split(":", 1)
        if len(parts) != 2:
            raise ValueError("Invalid cursor format")
        return int(parts[0]), parts[1]
    except Exception as e:
        raise ValueError(f"Failed to decode cursor: {e}")


def compute_replay_page(
    session_id: str,
    cursor: Optional[str],
    limit: int,
    event_types: Optional[List[str]],
    start_time: Optional[int],
    end_time: Optional[int],
    repo
) -> Dict[str, Any]:
    """
    Computes a single page of replay events with cumulative totals calculated at read time.
    Uses compound cursor-based pagination (tie-broken by ID) for stable paging.
    """
    if not repo.session_exists(session_id):
        raise KeyError(f"Session '{session_id}' not found.")

    # 1. Fetch all raw events in timeline order
    # (Must fetch all to ensure cumulative sums are mathematically correct)
    db_conn = repo.conn
    cursor_db = db_conn.cursor()
    cursor_db.execute(
        """
        SELECT id, type, timestamp, duration_ms, tokens_in, tokens_out, parent_id, metadata
        FROM events
        WHERE session_id = ?
        ORDER BY timestamp ASC, id ASC;
        """,
        (session_id,)
    )
    events_rows = cursor_db.fetchall()

    # 2. Fetch all file relevance records to map to events
    cursor_db.execute(
        """
        SELECT event_id, tokens_cost, is_wasted
        FROM file_relevance
        WHERE session_id = ?;
        """,
        (session_id,)
    )
    relevance_rows = cursor_db.fetchall()
    
    # Map event_id to their relevance entries
    event_to_relevance = {}
    for r in relevance_rows:
        e_id = r["event_id"]
        if e_id not in event_to_relevance:
            event_to_relevance[e_id] = []
        event_to_relevance[e_id].append(r)

    # 3. Calculate running cumulative stats over the entire sequence
    running_tokens_in = 0
    running_tokens_out = 0
    running_total_cost = 0
    running_wasted_cost = 0
    
    annotated_events = []
    
    for row in events_rows:
        e_id = row["id"]
        t_in = row["tokens_in"] or 0
        t_out = row["tokens_out"] or 0
        
        running_tokens_in += t_in
        running_tokens_out += t_out
        
        # Pull associated relevance entries for this event
        rel_entries = event_to_relevance.get(e_id, [])
        for rel in rel_entries:
            running_total_cost += rel["tokens_cost"]
            if rel["is_wasted"] == 1:
                running_wasted_cost += rel["tokens_cost"]
                
        running_wasted_pct = 0.0
        if running_total_cost > 0:
            running_wasted_pct = (running_wasted_cost / running_total_cost) * 100.0

        # Parse metadata
        meta = {}
        if row["metadata"]:
            try:
                meta = json.loads(row["metadata"]) if isinstance(row["metadata"], str) else row["metadata"]
            except Exception:
                pass

        annotated_events.append({
            "id": e_id,
            "session_id": session_id,
            "parent_id": row["parent_id"],
            "type": row["type"],
            "timestamp": row["timestamp"],
            "duration_ms": row["duration_ms"],
            "tokens_in": row["tokens_in"],
            "tokens_out": row["tokens_out"],
            "metadata": meta,
            "cumulative_tokens_in": running_tokens_in,
            "cumulative_tokens_out": running_tokens_out,
            "cumulative_wasted_pct": round(running_wasted_pct, 2)
        })

    # 4. Filter the annotated list
    filtered_events = []
    for ev in annotated_events:
        # Time window filters
        if start_time is not None and ev["timestamp"] < start_time:
            continue
        if end_time is not None and ev["timestamp"] > end_time:
            continue
        
        # Event type filters
        if event_types is not None and ev["type"] not in event_types:
            continue
            
        filtered_events.append(ev)

    # 5. Apply cursor-based pagination
    start_idx = 0
    if cursor:
        cursor_time, cursor_id = decode_cursor(cursor)
        for i, ev in enumerate(filtered_events):
            # Compound comparison for cursor tie-breaking:
            if (ev["timestamp"], ev["id"]) > (cursor_time, cursor_id):
                start_idx = i
                break
        else:
            # Cursor is beyond all events
            start_idx = len(filtered_events)

    # Slice the page
    page_events = filtered_events[start_idx : start_idx + limit]

    # 6. Generate next_cursor if there are more items
    next_cursor = None
    if start_idx + limit < len(filtered_events) and len(page_events) > 0:
        last_ev = page_events[-1]
        next_cursor = encode_cursor(last_ev["timestamp"], last_ev["id"])

    return {
        "events": page_events,
        "next_cursor": next_cursor
    }
