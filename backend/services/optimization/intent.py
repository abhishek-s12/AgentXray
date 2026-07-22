import json
import hashlib
from typing import Dict, Any, List

def get_intent_embedding(text: str) -> List[float]:
    """
    Generates a deterministic mock embedding vector of dimension 384 based on the text hash,
    simulating a sentence-transformers (all-MiniLM-L6-v2) embedding.
    """
    h = hashlib.sha256(text.encode("utf-8")).digest()
    dims = []
    for i in range(384):
        # Deterministic float value between 0.0 and 1.0 based on hash bytes
        val = ((h[i % len(h)] + i) % 256) / 255.0
        dims.append(round(val, 6))
    return dims

def get_intent_stage(session_id: str, conn) -> Dict[str, Any]:
    """
    Extracts the original task intent text from the session's first PromptStarted event's metadata.
    Returns: { "intent_text": str, "intent_embedding": List[float] }
    """
    if hasattr(conn, "get_session_first_prompt_metadata"):
        meta = conn.get_session_first_prompt_metadata(session_id)
    else:
        # Fallback for raw connections in older unit tests
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT metadata 
            FROM events 
            WHERE session_id = ? AND type = 'PromptStarted' 
            ORDER BY timestamp ASC, id ASC 
            LIMIT 1;
            """,
            (session_id,)
        )
        row = cursor.fetchone()
        meta = None
        if row and row["metadata"]:
            try:
                if isinstance(row["metadata"], str):
                    meta = json.loads(row["metadata"])
                else:
                    meta = dict(row["metadata"])
            except Exception:
                meta = None
            
    intent_text = ""
    if meta:
        intent_text = meta.get("prompt") or meta.get("user_message") or ""
            
    return {
        "intent_text": intent_text,
        "intent_embedding": get_intent_embedding(intent_text)
    }
