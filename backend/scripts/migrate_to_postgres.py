import os
import sys
import sqlite3
from typing import Optional

# Ensure backend directory is in sys.path
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from config import settings
from db.sqlite_backend import SqliteBackend
from db.postgres_backend import PostgresBackend

def migrate(sqlite_db_path: str, postgres_dsn: str):
    """
    Migrates all table data from SQLite to Postgres.
    """
    print(f"Starting migration from SQLite ({sqlite_db_path}) to Postgres...")

    if not os.path.exists(sqlite_db_path):
        print(f"Error: SQLite database file not found at {sqlite_db_path}")
        return False

    # Connect to SQLite
    sqlite_conn = sqlite3.connect(sqlite_db_path)
    sqlite_conn.row_factory = sqlite3.Row
    
    # Connect to Postgres
    postgres_backend = PostgresBackend(postgres_dsn)
    if not postgres_backend.check_health():
        print("Error: PostgreSQL database is unreachable.")
        sqlite_conn.close()
        return False

    sqlite_cur = sqlite_conn.cursor()

    try:
        # 1. Migrate session_status
        print("Migrating session_status...")
        sqlite_cur.execute("SELECT session_id, started_at, last_event_at, ended_at FROM session_status;")
        session_rows = sqlite_cur.fetchall()
        
        with postgres_backend.pool.connection() as conn:
            with conn.cursor() as cur:
                for r in session_rows:
                    cur.execute(
                        """
                        INSERT INTO session_status (session_id, started_at, last_event_at, ended_at)
                        VALUES (%s, %s, %s, %s)
                        ON CONFLICT (session_id) DO NOTHING;
                        """,
                        (r["session_id"], r["started_at"], r["last_event_at"], r["ended_at"])
                    )
            conn.commit()
        print(f"Migrated {len(session_rows)} session_status records.")

        # 2. Migrate events
        print("Migrating events...")
        sqlite_cur.execute("SELECT id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata, provider, model, reasoning_tokens FROM events;")
        total_events = 0
        while True:
            batch = sqlite_cur.fetchmany(1000)
            if not batch:
                break
            events_list = []
            for r in batch:
                events_list.append(dict(r))
            res = postgres_backend.insert_events_batch(events_list)
            total_events += len(res["accepted"]) + len(res["duplicates"])
        print(f"Migrated {total_events} events records.")

        # 3. Migrate file_relevance
        print("Migrating file_relevance...")
        sqlite_cur.execute("SELECT id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted FROM file_relevance;")
        total_fr = 0
        while True:
            batch = sqlite_cur.fetchmany(1000)
            if not batch:
                break
            fr_list = []
            for r in batch:
                fr_list.append(dict(r))
            res = postgres_backend.insert_file_relevance_batch(fr_list)
            total_fr += len(res["accepted"]) + len(res["duplicates"])
        print(f"Migrated {total_fr} file_relevance records.")

        # 4. Migrate bookmarks
        print("Migrating bookmarks...")
        sqlite_cur.execute("SELECT id, session_id, event_id, note, created_at FROM bookmarks;")
        bookmark_rows = sqlite_cur.fetchall()
        with postgres_backend.pool.connection() as conn:
            with conn.cursor() as cur:
                for r in bookmark_rows:
                    cur.execute(
                        """
                        INSERT INTO bookmarks (id, session_id, event_id, note, created_at)
                        VALUES (%s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO NOTHING;
                        """,
                        (r["id"], r["session_id"], r["event_id"], r["note"], r["created_at"])
                    )
            conn.commit()
        print(f"Migrated {len(bookmark_rows)} bookmarks records.")

        # 5. Migrate waste_findings
        print("Migrating waste_findings...")
        sqlite_cur.execute("SELECT id, session_id, rule_id, severity, title, description, related_event_ids, estimated_wasted_tokens, suggestion, computed_at FROM waste_findings;")
        waste_rows = sqlite_cur.fetchall()
        with postgres_backend.pool.connection() as conn:
            with conn.cursor() as cur:
                for r in waste_rows:
                    cur.execute(
                        """
                        INSERT INTO waste_findings (
                            id, session_id, rule_id, severity, title, 
                            description, related_event_ids, estimated_wasted_tokens, 
                            suggestion, computed_at
                        ) VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                        ON CONFLICT (id) DO NOTHING;
                        """,
                        (
                            r["id"], r["session_id"], r["rule_id"], r["severity"], r["title"],
                            r["description"], r["related_event_ids"], r["estimated_wasted_tokens"],
                            r["suggestion"], r["computed_at"]
                        )
                    )
            conn.commit()
        print(f"Migrated {len(waste_rows)} waste_findings records.")

        # 6. Migrate optimization_plans
        print("Migrating optimization_plans...")
        sqlite_cur.execute("SELECT id, session_id, token_budget, compress_with_llm, plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at FROM optimization_plans;")
        plan_rows = sqlite_cur.fetchall()
        with postgres_backend.pool.connection() as conn:
            with conn.cursor() as cur:
                for r in plan_rows:
                    cur.execute(
                        """
                        INSERT INTO optimization_plans (
                            id, session_id, token_budget, compress_with_llm,
                            plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at
                        ) VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                        ON CONFLICT (id) DO NOTHING;
                        """,
                        (
                            r["id"], r["session_id"], r["token_budget"], bool(r["compress_with_llm"]),
                            r["plan_json"], r["estimated_token_savings"], r["estimated_cost_savings_usd"],
                            r["created_at"]
                        )
                    )
            conn.commit()
        print(f"Migrated {len(plan_rows)} optimization_plans records.")

        print("Migration finished successfully.")
        return True
    except Exception as e:
        print(f"Error during migration: {e}")
        return False
    finally:
        sqlite_conn.close()
        postgres_backend.close()

if __name__ == "__main__":
    sqlite_db = os.getenv("DB_PATH", ".agentxray/session.db")
    pg_dsn = os.getenv("DATABASE_URL")
    if not pg_dsn:
        print("Error: DATABASE_URL environment variable must be set.")
        sys.exit(1)
    
    success = migrate(sqlite_db, pg_dsn)
    sys.exit(0 if success else 1)
