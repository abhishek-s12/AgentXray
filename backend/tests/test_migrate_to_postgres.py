import os
import uuid
import pytest
import sqlite3
from psycopg.rows import dict_row
from scripts.migrate_to_postgres import migrate
from tests.test_storage_backend_contract import is_postgres_available, setup_postgres_schema, POSTGRES_TEST_DSN
from db.postgres_backend import PostgresBackend
from migrations.run_migrations import run_migrations

def test_migrate_to_postgres():
    """
    Seeds a temporary SQLite database, runs the migrate script to copy it to Postgres (if available),
    and asserts that all records are copied correctly.
    """
    # 1. Create a temporary SQLite database and run SQLite migrations
    db_file = f"test_migrate_source_{uuid.uuid4().hex}.db"
    run_migrations(db_file)
    
    # 2. Seed dummy records in SQLite
    sqlite_conn = sqlite3.connect(db_file)
    sqlite_cur = sqlite_conn.cursor()
    
    session_id = "test-mig-session"
    
    # Seed session_status
    sqlite_cur.execute(
        "INSERT INTO session_status (session_id, started_at, last_event_at, ended_at) VALUES (?, ?, ?, ?);",
        (session_id, 1710000000000, 1710000005000, 1710000010000)
    )
    
    # Seed events
    sqlite_cur.execute(
        """
        INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata, provider, model, reasoning_tokens)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        ("evt-mig-1", session_id, None, "PromptStarted", 1710000000000, 200, 100, 0, '{"prompt": "hi"}', "anthropic", "claude-sonnet-4-6", 0)
    )
    
    # Seed file_relevance
    sqlite_cur.execute(
        """
        INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        ("fr-mig-1", session_id, "evt-mig-1", "src/code.py", 350, 0.4, 0.6, 0.5, 0)
    )
    
    # Seed bookmarks
    sqlite_cur.execute(
        "INSERT INTO bookmarks (id, session_id, event_id, note, created_at) VALUES (?, ?, ?, ?, ?);",
        ("bm-mig-1", session_id, "evt-mig-1", "Migrate note", 1710000001000)
    )
    
    # Seed waste_findings
    sqlite_cur.execute(
        """
        INSERT INTO waste_findings (id, session_id, rule_id, severity, title, description, related_event_ids, estimated_wasted_tokens, suggestion, computed_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        ("wf-mig-1", session_id, "wf_rule_1", "low", "title", "desc", '["evt-mig-1"]', 100, "sugg", 1710000002000)
    )
    
    # Seed optimization_plans
    sqlite_cur.execute(
        """
        INSERT INTO optimization_plans (id, session_id, token_budget, compress_with_llm, plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?);
        """,
        ("plan-mig-1", session_id, 1000, 0, '{"data": "mig"}', 500, 0.02, 1710000003000)
    )
    
    sqlite_conn.commit()
    sqlite_conn.close()

    # 3. Check if Postgres is available to complete end-to-end assertions
    if not is_postgres_available():
        # Cleanup sqlite file
        try:
            os.remove(db_file)
        except Exception:
            pass
        pytest.skip("PostgreSQL test database not available. Skipping end-to-end migration tests.")

    # 4. Initialize Postgres test schema
    setup_postgres_schema()
    pg_backend = PostgresBackend(POSTGRES_TEST_DSN)
    
    # Empty Postgres tables
    with pg_backend.pool.connection() as conn:
        with conn.cursor() as cur:
            cur.execute("TRUNCATE TABLE optimization_plans, bookmarks, waste_findings, file_relevance, events, session_status CASCADE;")
        conn.commit()

    # 5. Run migration
    success = migrate(db_file, POSTGRES_TEST_DSN)
    assert success is True

    # 6. Verify data copied to Postgres correctly
    with pg_backend.pool.connection() as conn:
        with conn.cursor(row_factory=dict_row) as cur:
            # We will use raw queries to make sure everything matches what was written
            cur.execute("SELECT session_id, started_at, last_event_at, ended_at FROM session_status;")
            ss_row = cur.fetchone()
            assert ss_row is not None
            assert ss_row["session_id"] == session_id
            assert int(ss_row["started_at"]) == 1710000000000
            
            cur.execute("SELECT id, session_id, type, provider, model FROM events;")
            evt_row = cur.fetchone()
            assert evt_row is not None
            assert evt_row["id"] == "evt-mig-1"
            assert evt_row["provider"] == "anthropic"
            assert evt_row["model"] == "claude-sonnet-4-6"

            cur.execute("SELECT id, file_path, tokens_cost, is_wasted FROM file_relevance;")
            fr_row = cur.fetchone()
            assert fr_row is not None
            assert fr_row["id"] == "fr-mig-1"
            assert fr_row["file_path"] == "src/code.py"
            assert bool(fr_row["is_wasted"]) is False

            cur.execute("SELECT id, note FROM bookmarks;")
            bm_row = cur.fetchone()
            assert bm_row is not None
            assert bm_row["id"] == "bm-mig-1"
            assert bm_row["note"] == "Migrate note"

            cur.execute("SELECT id, rule_id, estimated_wasted_tokens FROM waste_findings;")
            wf_row = cur.fetchone()
            assert wf_row is not None
            assert wf_row["id"] == "wf-mig-1"
            assert int(wf_row["estimated_wasted_tokens"]) == 100

            cur.execute("SELECT id, token_budget, compress_with_llm FROM optimization_plans;")
            plan_row = cur.fetchone()
            assert plan_row is not None
            assert plan_row["id"] == "plan-mig-1"
            assert int(plan_row["token_budget"]) == 1000
            assert bool(plan_row["compress_with_llm"]) is False

    # Cleanup sqlite file and pg_backend
    pg_backend.close()
    try:
        os.remove(db_file)
    except Exception:
        pass
