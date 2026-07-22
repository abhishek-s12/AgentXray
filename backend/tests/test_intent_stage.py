import sqlite3
import json
import pytest
from services.optimization.intent import get_intent_stage, get_intent_embedding

def test_get_intent_embedding():
    embedding = get_intent_embedding("Test Prompt")
    assert len(embedding) == 384
    assert all(isinstance(v, float) for v in embedding)
    # Check determinism
    assert get_intent_embedding("Test Prompt") == embedding
    assert get_intent_embedding("Different Prompt") != embedding

def test_get_intent_stage():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    conn.execute(
        """
        CREATE TABLE events (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            parent_id TEXT NULL,
            type TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            duration_ms INTEGER NULL,
            tokens_in INTEGER NULL,
            tokens_out INTEGER NULL,
            metadata TEXT NULL
        );
        """
    )
    
    session_id = "test-session-123"
    metadata_json = json.dumps({"prompt": "Generate a FastAPI server with SQLite backend"})
    
    conn.execute(
        """
        INSERT INTO events (id, session_id, type, timestamp, metadata)
        VALUES ('evt-1', ?, 'PromptStarted', 1000, ?);
        """,
        (session_id, metadata_json)
    )
    conn.commit()

    res = get_intent_stage(session_id, conn)
    assert res["intent_text"] == "Generate a FastAPI server with SQLite backend"
    assert len(res["intent_embedding"]) == 384
    
    # Test session with no PromptStarted event
    res_empty = get_intent_stage("nonexistent-session", conn)
    assert res_empty["intent_text"] == ""
    assert len(res_empty["intent_embedding"]) == 384
