import os
import sys
import tempfile
import sqlite3
import pytest
from fastapi.testclient import TestClient

# Add backend directory to sys.path so tests can import modules directly
backend_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if backend_dir not in sys.path:
    sys.path.insert(0, backend_dir)

from main import app
from db import get_repository, SessionRepository
from migrations.run_migrations import run_migrations

@pytest.fixture(scope="session")
def test_db():
    """Creates a temporary SQLite file and runs migrations against it."""
    db_fd, db_path = tempfile.mkstemp()
    os.close(db_fd)
    
    # Set the DB_PATH environment variable for safety, though we override via dependency
    os.environ["DB_PATH"] = db_path

    # Run migrations
    run_migrations(db_path)

    # Seed fake sessions
    conn = sqlite3.connect(db_path)
    try:
        # Seed Session 1
        conn.executemany(
            """
            INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            [
                ("evt-1-1", "session-1", None, "PromptStarted", 1710000000000, None, 500, None, '{"prompt": "hello"}'),
                ("evt-1-2", "session-1", "evt-1-1", "FileRead", 1710000001000, None, None, None, '{"file_path": "src/main.py"}'),
                ("evt-1-3", "session-1", "evt-1-1", "FileRead", 1710000002000, None, None, None, '{"file_path": "src/utils.py"}'),
                ("evt-1-4", "session-1", "evt-1-1", "ResponseFinished", 1710000005000, 5000, None, 150, '{"response": "done"}'),
            ]
        )
        conn.executemany(
            """
            INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            [
                ("rel-1-1", "session-1", "evt-1-2", "src/main.py", 2000, 0.8, 0.7, 0.77, 0),
                ("rel-1-2", "session-1", "evt-1-3", "src/utils.py", 8000, 0.0, 0.1, 0.03, 1),
            ]
        )

        # Seed Session 2
        conn.executemany(
            """
            INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            [
                ("evt-2-1", "session-2", None, "PromptStarted", 1720000000000, None, 1000, None, '{"prompt": "test"}'),
                ("evt-2-2", "session-2", "evt-2-1", "FileRead", 1720000001000, None, None, None, '{"file_path": "tests/test.py"}'),
                ("evt-2-3", "session-2", "evt-2-1", "FileRead", 1720000002000, None, None, None, '{"file_path": "README.md"}'),
                ("evt-2-4", "session-2", "evt-2-1", "ResponseFinished", 1720000006000, 6000, None, 300, '{"response": "success"}'),
            ]
        )
        conn.executemany(
            """
            INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
            """,
            [
                ("rel-2-1", "session-2", "evt-2-2", "tests/test.py", 5000, 0.9, 0.9, 0.9, 0),
                ("rel-2-2", "session-2", "evt-2-3", "README.md", 15000, 0.0, 0.05, 0.015, 1),
            ]
        )
        conn.commit()
    finally:
        conn.close()

    yield db_path

    # Cleanup temp file
    if os.path.exists(db_path):
        os.remove(db_path)

@pytest.fixture
def client(test_db):
    """Overrides the database repository dependency and returns a FastAPI TestClient."""
    def override_get_repository():
        conn = sqlite3.connect(test_db, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield SessionRepository(conn)
        finally:
            conn.close()
            
    app.dependency_overrides[get_repository] = override_get_repository
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()
