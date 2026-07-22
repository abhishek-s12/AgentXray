import os
import time
import uuid
import pytest
import sqlite3
from typing import Generator

from db.base import StorageBackend
from db.sqlite_backend import SqliteBackend, SessionNotFoundError, DatabaseError
from db.postgres_backend import PostgresBackend
from migrations.run_migrations import run_migrations

# Test PostgreSQL connection details
POSTGRES_TEST_DSN = os.getenv("TEST_DATABASE_URL", "postgresql://postgres:postgres@localhost:5432/agentxray_test")

def is_postgres_available() -> bool:
    """Checks if the PostgreSQL test database is reachable."""
    import psycopg
    try:
        # Try to connect with a short timeout
        conn = psycopg.connect(POSTGRES_TEST_DSN, connect_timeout=2)
        conn.close()
        return True
    except Exception:
        return False

def setup_postgres_schema():
    """Runs Alembic programmatically to upgrade the test database to the head revision."""
    from alembic.config import Config
    from alembic import command
    
    # Also ensure the database itself exists (if we have access to postgres default db)
    import psycopg
    try:
        # Connect to default 'postgres' database to create the test database if it does not exist
        default_dsn = POSTGRES_TEST_DSN.rsplit("/", 1)[0] + "/postgres"
        conn = psycopg.connect(default_dsn, autocommit=True)
        cur = conn.cursor()
        cur.execute("SELECT 1 FROM pg_database WHERE datname = 'agentxray_test';")
        if not cur.fetchone():
            cur.execute("CREATE DATABASE agentxray_test;")
        conn.close()
    except Exception:
        pass # If we can't create it, assume it already exists or we don't have permissions

    # Run Alembic migrations
    alembic_cfg = Config("alembic.ini")
    
    # Override URL to use our test DSN
    db_url = POSTGRES_TEST_DSN
    if db_url.startswith("postgres://"):
        db_url = db_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif db_url.startswith("postgresql://"):
        db_url = db_url.replace("postgresql://", "postgresql+psycopg://", 1)
        
    alembic_cfg.set_main_option("sqlalchemy.url", db_url)
    
    # Downgrade first to clear schema, then upgrade
    try:
        command.downgrade(alembic_cfg, "base")
    except Exception:
        pass
    command.upgrade(alembic_cfg, "head")

@pytest.fixture(params=["sqlite", "postgres"])
def backend(request) -> Generator[StorageBackend, None, None]:
    """Provides a clean instance of the parameterized database backend under test."""
    if request.param == "sqlite":
        db_file = f"test_contract_{uuid.uuid4().hex}.db"
        run_migrations(db_file)
        
        conn = sqlite3.connect(db_file)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        
        backend_inst = SqliteBackend(conn)
        yield backend_inst
        
        conn.close()
        try:
            os.remove(db_file)
        except Exception:
            pass
    else:
        if not is_postgres_available():
            pytest.skip("PostgreSQL test database is not available on localhost:5432")

        setup_postgres_schema()
        backend_inst = PostgresBackend(POSTGRES_TEST_DSN)
        
        # Clean tables before test run
        with backend_inst.pool.connection() as conn:
            with conn.cursor() as cur:
                cur.execute("TRUNCATE TABLE optimization_plans, bookmarks, waste_findings, file_relevance, events, session_status CASCADE;")
            conn.commit()
            
        yield backend_inst
        backend_inst.close()

# ----------------- CONTRACT TESTS -----------------

def test_check_health(backend):
    assert backend.check_health() is True

def test_session_not_found_on_empty(backend):
    session_id = "nonexistent-session"
    assert backend.session_exists(session_id) is False
    with pytest.raises(SessionNotFoundError):
        backend.get_session_summary(session_id)

def test_idempotent_event_ingestion(backend):
    session_id = "contract-sess-1"
    evt1_id = "evt-c-1"
    
    events = [
        {
            "id": evt1_id,
            "session_id": session_id,
            "parent_id": None,
            "type": "PromptStarted",
            "timestamp": 1710000000000,
            "duration_ms": 150,
            "tokens_in": 100,
            "tokens_out": None,
            "metadata": {"prompt": "Hello"},
            "provider": "openai",
            "model": "gpt-5",
            "reasoning_tokens": 50
        }
    ]
    
    # 1. First insert
    res = backend.insert_events_batch(events)
    assert evt1_id in res["accepted"]
    assert evt1_id not in res["duplicates"]
    assert backend.session_exists(session_id) is True
    
    # 2. Second duplicate insert (idempotency check)
    res2 = backend.insert_events_batch(events)
    assert evt1_id not in res2["accepted"]
    assert evt1_id in res2["duplicates"]
    
    # Verify metadata formatting and retrieval
    timeline = backend.get_session_timeline(session_id)
    assert len(timeline) == 1
    assert timeline[0]["id"] == evt1_id
    assert timeline[0]["metadata"]["prompt"] == "Hello"
    assert timeline[0]["tokens_in"] == 100
    
    # Verify events retrieval details
    evts = backend.get_session_events(session_id)
    assert len(evts) == 1
    assert evts[0]["provider"] == "openai"
    assert evts[0]["model"] == "gpt-5"
    assert evts[0]["reasoning_tokens"] == 50

def test_idempotent_file_relevance_ingestion(backend):
    session_id = "contract-sess-2"
    evt_id = "evt-c-2"
    fr_id = "fr-c-1"
    
    # Events constraint
    backend.insert_events_batch([{
        "id": evt_id, "session_id": session_id, "type": "FileRead", "timestamp": 1710000000000
    }])
    
    rows = [
        {
            "id": fr_id,
            "session_id": session_id,
            "event_id": evt_id,
            "file_path": "src/main.py",
            "tokens_cost": 500,
            "symbol_overlap_score": 0.8,
            "embedding_similarity_score": 0.9,
            "relevance_score": 0.85,
            "is_wasted": False
        }
    ]
    
    # 1. First insert
    res = backend.insert_file_relevance_batch(rows)
    assert fr_id in res["accepted"]
    assert fr_id not in res["duplicates"]
    
    # 2. Duplicate insert
    res2 = backend.insert_file_relevance_batch(rows)
    assert fr_id not in res2["accepted"]
    assert fr_id in res2["duplicates"]
    
    # Verify retrieval
    files = backend.get_session_files(session_id)
    assert len(files) == 1
    assert files[0]["file_path"] == "src/main.py"
    assert files[0]["is_wasted"] is False
    assert files[0]["tokens_cost"] == 500

def test_bookmarks_crud(backend):
    session_id = "contract-sess-3"
    evt_id = "evt-c-3"
    bm_id = "bm-c-1"
    
    backend.insert_events_batch([{
        "id": evt_id, "session_id": session_id, "type": "PromptStarted", "timestamp": 1710000000000
    }])
    
    # 1. Add Bookmark
    bm = backend.add_bookmark(bm_id, session_id, evt_id, "Great event", 1710000000100)
    assert bm["id"] == bm_id
    assert bm["note"] == "Great event"
    
    # 2. Verify owners
    assert backend.event_belongs_to_session(evt_id, session_id) is True
    assert backend.event_belongs_to_session("wrong-evt", session_id) is False
    
    # 3. List Bookmarks
    bookmarks = backend.get_bookmarks(session_id)
    assert len(bookmarks) == 1
    assert bookmarks[0]["note"] == "Great event"
    
    # 4. Delete Bookmark
    assert backend.delete_bookmark(bm_id) is True
    assert backend.delete_bookmark(bm_id) is False  # Already gone
    assert len(backend.get_bookmarks(session_id)) == 0

def test_waste_findings_caching(backend):
    session_id = "contract-sess-4"
    computed_at = int(time.time() * 1000)
    
    findings = [
        {
            "rule_id": "rule_unused_files",
            "severity": "high",
            "title": "Unused files in context",
            "description": "Some files were loaded but never referenced.",
            "related_event_ids": ["evt-1", "evt-2"],
            "estimated_wasted_tokens": 1500,
            "suggestion": "Remove src/unused.py"
        }
    ]
    
    # Save findings
    backend.save_waste_findings(session_id, findings, computed_at)
    
    # Verify computation timestamp
    computed_ts = backend.get_waste_findings_computed_at(session_id)
    assert computed_ts == computed_at
    
    # Verify retrieval
    saved = backend.get_waste_findings(session_id)
    assert len(saved) == 1
    assert saved[0]["rule_id"] == "rule_unused_files"
    assert saved[0]["estimated_wasted_tokens"] == 1500
    assert saved[0]["related_event_ids"] == ["evt-1", "evt-2"]

def test_optimization_plans(backend):
    session_id = "contract-sess-5"
    plan_id = "plan-c-1"
    created_at = int(time.time() * 1000)
    
    plan_data = {
        "session_id": session_id,
        "token_budget": 5000,
        "compress_with_llm": True,
        "estimated_token_savings": 1200,
        "estimated_cost_savings_usd": 0.045
    }
    
    # 1. Save Plan
    res = backend.add_optimization_plan(
        plan_id=plan_id,
        session_id=session_id,
        token_budget=5000,
        compress_with_llm=True,
        plan_json='{"included": [], "compressed": []}',
        estimated_token_savings=1200,
        estimated_cost_savings_usd=0.045,
        created_at=created_at
    )
    assert res["id"] == plan_id
    
    # 2. List plans
    plans = backend.list_optimization_plans(session_id)
    assert len(plans) == 1
    assert plans[0]["id"] == plan_id
    assert plans[0]["token_budget"] == 5000
    
    # 3. Get Plan Details
    details = backend.get_optimization_plan(plan_id)
    assert details is not None
    assert details["token_budget"] == 5000
    assert details["compress_with_llm"] is True
    # In SQLite, details["plan_json"] is returned as JSON string
    # In Postgres, details["plan_json"] is returned as a dict or string (we handle both in routers)
    import json
    parsed = json.loads(details["plan_json"]) if isinstance(details["plan_json"], str) else details["plan_json"]
    assert parsed["included"] == []

def test_session_lifecycle_and_statistics(backend):
    session_id = "contract-sess-6"
    evt1 = "evt-c-6-1"
    evt2 = "evt-c-6-2"
    fr1 = "fr-c-6-1"
    now_ms = int(time.time() * 1000)
    # 1. Ingest events
    backend.insert_events_batch([
        {"id": evt1, "session_id": session_id, "type": "PromptStarted", "timestamp": now_ms - 5000, "tokens_in": 100, "tokens_out": 0, "provider": "anthropic", "model": "default"},
        {"id": evt2, "session_id": session_id, "type": "PromptFinished", "timestamp": now_ms, "tokens_in": 0, "tokens_out": 200, "provider": "anthropic", "model": "default"}
    ])
    
    # 2. Ingest file relevance
    backend.insert_file_relevance_batch([
        {"id": fr1, "session_id": session_id, "event_id": evt1, "file_path": "main.py", "tokens_cost": 400, "symbol_overlap_score": 0.5, "embedding_similarity_score": 0.5, "relevance_score": 0.5, "is_wasted": True}
    ])
    
    # 3. Retrieve summary
    summary = backend.get_session_summary(session_id)
    assert summary["total_tokens"] == 300
    assert summary["total_tokens_wasted"] == 400
    assert summary["wasted_context_pct"] == 100.0
    assert len(summary["top_wasted_files"]) == 1
    assert summary["top_wasted_files"][0]["file_path"] == "main.py"
    
    # 4. List sessions
    sessions = backend.list_sessions(limit=10, offset=0)
    # Verify target session is listed
    target = [s for s in sessions if s["session_id"] == session_id]
    assert len(target) == 1
    print("\n--- DEBUG TARGET ---", target[0])
    print("--- DEBUG NOW_MS ---", now_ms)
    assert target[0]["total_tokens_in"] == 100
    assert target[0]["total_tokens_out"] == 200
    assert target[0]["is_live"] is True
    
    # 5. End session
    backend.end_session(session_id, 3000)
    sessions2 = backend.list_sessions(limit=10, offset=0)
    target2 = [s for s in sessions2 if s["session_id"] == session_id]
    assert target2[0]["is_live"] is False
    assert target2[0]["ended_at"] == 3000
