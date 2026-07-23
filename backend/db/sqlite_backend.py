import os
import sqlite3
import json
from typing import List, Dict, Any, Optional
from config import settings

# --- ORM DESIGN DECISION ---
# We avoid using an ORM (like SQLAlchemy) and migrations framework (like Alembic) 
# for AgentXray because the project is a local-first, lightweight MVP with a 
# simple two-table schema (events and file_relevance). Adding an ORM would introduce 
# unnecessary overhead, slow down start times, complicate installation requirements, 
# and increase complexity for local deployments. A raw sqlite3-based repository layer 
# combined with simple numbered SQL files gives us complete control over performance, 
# schema migrations, and database connections without adding external system dependencies.

class SessionNotFoundError(Exception):
    """Raised when a requested session is not found in the database."""
    def __init__(self, session_id: str):
        super().__init__(f"Session with ID '{session_id}' not found.")
        self.session_id = session_id


class DatabaseError(Exception):
    """Raised when database errors occur during querying."""
    pass


def get_db_connection() -> sqlite3.Connection:
    """Creates a database connection and sets the row factory to sqlite3.Row."""
    # Ensure database folder exists in case database has not been initialized
    db_dir = os.path.dirname(settings.db_path)
    if db_dir and not os.path.exists(db_dir):
        os.makedirs(db_dir, exist_ok=True)
        
    try:
        conn = sqlite3.connect(settings.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        # Enable foreign keys support in SQLite
        conn.execute("PRAGMA foreign_keys = ON;")
        # Enabling Write-Ahead Logging (WAL) allows concurrent readers and a writer to access
        # the SQLite database without locking/blocking errors.
        conn.execute("PRAGMA journal_mode = WAL;")
        # Set busy_timeout to wait up to 5000ms before returning a SQLITE_BUSY error
        conn.execute("PRAGMA busy_timeout = 5000;")
        return conn
    except Exception as e:
        raise DatabaseError(f"Failed to connect to database: {e}")


from db.base import StorageBackend

class SqliteBackend(StorageBackend):
    PLUGIN_API_VERSION = "1.0"

    def __init__(self, conn: sqlite3.Connection):
        self.conn = conn

    def check_health(self) -> bool:
        """Pings the database to verify active connection."""
        try:
            cursor = self.conn.cursor()
            cursor.execute("SELECT 1;")
            cursor.fetchone()
            return True
        except Exception:
            return False

    def session_exists(self, session_id: str) -> bool:
        """Checks if a session exists in the events table."""
        cursor = self.conn.cursor()
        cursor.execute("SELECT 1 FROM events WHERE session_id = ? LIMIT 1;", (session_id,))
        return cursor.fetchone() is not None

    def list_sessions(self, limit: int = 50, offset: int = 0, provider: Optional[str] = None) -> List[Dict[str, Any]]:
        """
        Lists all sessions with summary statistics.
        Sorted by started_at descending.
        """
        query = """
            SELECT * FROM (
                SELECT 
                    e.session_id,
                    MIN(e.timestamp) as started_at,
                    COALESCE(
                        ss.ended_at,
                        CASE 
                            WHEN SUM(CASE WHEN e.type = 'ResponseFinished' THEN 1 ELSE 0 END) > 0 
                            THEN MAX(e.timestamp) 
                            ELSE NULL 
                        END
                    ) as ended_at,
                    COALESCE(ss.last_event_at, MAX(e.timestamp)) as last_event_at,
                    COALESCE(SUM(e.tokens_in), 0) as total_tokens_in,
                    COALESCE(SUM(e.tokens_out), 0) as total_tokens_out,
                    (SELECT COUNT(DISTINCT fr.file_path) FROM file_relevance fr WHERE fr.session_id = e.session_id) as file_count,
                    (SELECT COALESCE(SUM(fr.tokens_cost), 0) FROM file_relevance fr WHERE fr.session_id = e.session_id) as total_tokens_cost,
                    (SELECT COALESCE(SUM(fr.tokens_cost), 0) FROM file_relevance fr WHERE fr.session_id = e.session_id AND fr.is_wasted = 1) as wasted_tokens_cost,
                    COALESCE(
                        (SELECT provider FROM events e2 WHERE e2.session_id = e.session_id ORDER BY e2.timestamp ASC, e2.id ASC LIMIT 1),
                        'anthropic'
                    ) as provider
                FROM events e
                LEFT JOIN session_status ss ON e.session_id = ss.session_id
                GROUP BY e.session_id
            )
            WHERE (? IS NULL OR provider = ?)
            ORDER BY started_at DESC
            LIMIT ? OFFSET ?;
        """
        try:
            import time
            cursor = self.conn.cursor()
            cursor.execute(query, (provider, provider, limit, offset))
            rows = cursor.fetchall()
            
            # Fetch all events with token usage for these sessions to calculate provider-aware cost
            session_ids = [row["session_id"] for row in rows]
            session_costs = {}
            if session_ids:
                placeholders = ",".join(["?"] * len(session_ids))
                events_query = f"""
                    SELECT session_id, provider, model, timestamp, 
                           COALESCE(tokens_in, 0) as tokens_in, 
                           COALESCE(tokens_out, 0) as tokens_out, 
                           COALESCE(reasoning_tokens, 0) as reasoning_tokens
                    FROM events
                    WHERE session_id IN ({placeholders}) AND (tokens_in > 0 OR tokens_out > 0)
                """
                cursor.execute(events_query, session_ids)
                event_rows = cursor.fetchall()
                
                from services.cost_calculator import get_cost
                for er in event_rows:
                    sid = er["session_id"]
                    evt_cost = get_cost(
                        self.conn,
                        er["provider"],
                        er["model"],
                        er["timestamp"],
                        er["tokens_in"],
                        er["tokens_out"],
                        er["reasoning_tokens"]
                    )
                    session_costs[sid] = session_costs.get(sid, 0.0) + evt_cost

            # 10 minutes in ms = 600,000
            now_ms = int(time.time() * 1000)
            
            sessions = []
            for row in rows:
                total_in = row["total_tokens_in"]
                total_out = row["total_tokens_out"]
                total_cost = row["total_tokens_cost"]
                wasted_cost = row["wasted_tokens_cost"]
                
                # Calculate wasted_context_pct
                wasted_pct = 0.0
                if total_cost > 0:
                    wasted_pct = float(wasted_cost) / float(total_cost) * 100.0

                # Compute is_live: active (ended_at is None) and last event is not older than 10 minutes (600,000 ms)
                ended_at = row["ended_at"]
                last_event_at = row["last_event_at"]
                is_live = False
                if ended_at is None and last_event_at is not None:
                    is_live = (now_ms - last_event_at) <= 600000

                sessions.append({
                    "session_id": row["session_id"],
                    "started_at": row["started_at"],
                    "ended_at": ended_at,
                    "is_live": is_live,
                    "total_tokens_in": total_in,
                    "total_tokens_out": total_out,
                    "file_count": row["file_count"],
                    "wasted_context_pct": round(wasted_pct, 2),
                    "estimated_cost_usd": round(session_costs.get(row["session_id"], 0.0), 6),
                    "provider": row["provider"]
                })
            return sessions
        except Exception as e:
            raise DatabaseError(f"Failed to query sessions: {e}")

    def get_session_timeline(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Retrieves ordered list of events for a given session.
        404 if session doesn't exist.
        """
        if not self.session_exists(session_id):
            raise SessionNotFoundError(session_id)

        query = """
            SELECT id, type, timestamp, duration_ms, tokens_in, tokens_out, parent_id, metadata, provider, model, reasoning_tokens
            FROM events
            WHERE session_id = ?
            ORDER BY timestamp ASC;
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            rows = cursor.fetchall()
            
            events = []
            for row in rows:
                meta = {}
                if row["metadata"]:
                    try:
                        meta = json.loads(row["metadata"])
                    except json.JSONDecodeError:
                        meta = {"raw": row["metadata"]}

                events.append({
                    "id": row["id"],
                    "type": row["type"],
                    "timestamp": row["timestamp"],
                    "duration_ms": row["duration_ms"],
                    "tokens_in": row["tokens_in"],
                    "tokens_out": row["tokens_out"],
                    "parent_id": row["parent_id"],
                    "metadata": meta,
                    "provider": row["provider"],
                    "model": row["model"],
                    "reasoning_tokens": row["reasoning_tokens"]
                })
            return events
        except Exception as e:
            raise DatabaseError(f"Failed to query timeline for session '{session_id}': {e}")

    def get_session_files(
        self, session_id: str, sort_by: str = "tokens_cost", order: str = "desc"
    ) -> List[Dict[str, Any]]:
        """
        Retrieves files metadata with relevance score info.
        Validates sort_by and order arguments to prevent SQL injection.
        """
        if not self.session_exists(session_id):
            raise SessionNotFoundError(session_id)

        # Allowlist validation
        allowed_sort_by = {"relevance_score", "tokens_cost"}
        allowed_order = {"asc", "desc"}

        if sort_by not in allowed_sort_by:
            sort_by = "tokens_cost"
        if order not in allowed_order:
            order = "desc"

        query = f"""
            SELECT file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted
            FROM file_relevance
            WHERE session_id = ?
            ORDER BY {sort_by} {order.upper()};
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            rows = cursor.fetchall()
            
            files = []
            for row in rows:
                files.append({
                    "file_path": row["file_path"],
                    "tokens_cost": row["tokens_cost"],
                    "symbol_overlap_score": row["symbol_overlap_score"],
                    "embedding_similarity_score": row["embedding_similarity_score"],
                    "relevance_score": row["relevance_score"],
                    "is_wasted": bool(row["is_wasted"])
                })
            return files
        except Exception as e:
            raise DatabaseError(f"Failed to query file relevance for session '{session_id}': {e}")

    def get_session_summary(self, session_id: str) -> Dict[str, Any]:
        """
        Gets aggregate session statistics and top wasted files.
        404 if session doesn't exist.
        """
        if not self.session_exists(session_id):
            raise SessionNotFoundError(session_id)

        # 1. Total tokens in/out from events
        tokens_query = """
            SELECT COALESCE(SUM(tokens_in), 0) as total_in, COALESCE(SUM(tokens_out), 0) as total_out
            FROM events
            WHERE session_id = ?;
        """
        # 2. Total cost & wasted cost from file_relevance
        relevance_query = """
            SELECT 
                COALESCE(SUM(tokens_cost), 0) as total_cost,
                COALESCE(SUM(CASE WHEN is_wasted = 1 THEN tokens_cost ELSE 0 END), 0) as wasted_cost
            FROM file_relevance
            WHERE session_id = ?;
        """
        # 3. Top 5 wasted files by tokens_cost
        top_wasted_query = """
            SELECT file_path, tokens_cost, relevance_score
            FROM file_relevance
            WHERE session_id = ? AND is_wasted = 1
            ORDER BY tokens_cost DESC
            LIMIT 5;
        """

        try:
            cursor = self.conn.cursor()
            
            # Tokens
            cursor.execute(tokens_query, (session_id,))
            tokens_row = cursor.fetchone()
            total_in = tokens_row["total_in"]
            total_out = tokens_row["total_out"]
            total_tokens = total_in + total_out

            # Relevance
            cursor.execute(relevance_query, (session_id,))
            relevance_row = cursor.fetchone()
            total_tokens_cost = relevance_row["total_cost"]
            total_tokens_wasted = relevance_row["wasted_cost"]

            # Top wasted files
            cursor.execute(top_wasted_query, (session_id,))
            wasted_files_rows = cursor.fetchall()
            top_wasted_files = [
                {
                    "file_path": r["file_path"],
                    "tokens_cost": r["tokens_cost"],
                    "relevance_score": r["relevance_score"]
                }
                for r in wasted_files_rows
            ]

            # Calculate wasted percentage
            wasted_pct = 0.0
            if total_tokens_cost > 0:
                wasted_pct = float(total_tokens_wasted) / float(total_tokens_cost) * 100.0

            # Calculate provider-aware cost and breakdown
            cursor.execute(
                """
                SELECT provider, model, timestamp, 
                       COALESCE(tokens_in, 0) as tokens_in, 
                       COALESCE(tokens_out, 0) as tokens_out, 
                       COALESCE(reasoning_tokens, 0) as reasoning_tokens
                FROM events
                WHERE session_id = ? AND (tokens_in > 0 OR tokens_out > 0)
                """,
                (session_id,)
            )
            event_rows = cursor.fetchall()

            from services.cost_calculator import get_cost
            
            groups = {}
            total_est_cost = 0.0
            for er in event_rows:
                prov = er["provider"]
                mod = er["model"]
                t_in = er["tokens_in"]
                t_out = er["tokens_out"]
                r_tokens = er["reasoning_tokens"]
                
                evt_cost = get_cost(self.conn, prov, mod, er["timestamp"], t_in, t_out, r_tokens)
                total_est_cost += evt_cost
                
                key = (prov, mod)
                if key not in groups:
                    groups[key] = {
                        "provider": prov,
                        "model": mod,
                        "tokens_in": 0,
                        "tokens_out": 0,
                        "reasoning_tokens": 0,
                        "cost_usd": 0.0
                    }
                  
                groups[key]["tokens_in"] += t_in
                groups[key]["tokens_out"] += t_out
                groups[key]["reasoning_tokens"] += r_tokens
                groups[key]["cost_usd"] += evt_cost

            cost_by_provider = []
            for g in groups.values():
                cost_by_provider.append({
                    "provider": g["provider"],
                    "model": g["model"],
                    "tokens_in": g["tokens_in"],
                    "tokens_out": g["tokens_out"],
                    "reasoning_tokens": g["reasoning_tokens"],
                    "cost_usd": round(g["cost_usd"], 6)
                })

            return {
                "session_id": session_id,
                "total_tokens": total_tokens,
                "total_tokens_wasted": total_tokens_wasted,
                "wasted_context_pct": round(wasted_pct, 2),
                "top_wasted_files": top_wasted_files,
                "estimated_cost_usd": round(total_est_cost, 6),
                "cost_by_provider": cost_by_provider
            }
        except Exception as e:
            raise DatabaseError(f"Failed to query summary for session '{session_id}': {e}")

    def insert_events_batch(self, events: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """
        Idempotently inserts a batch of events inside a single transaction.
        Updates/inserts the session liveness metadata in session_status table.
        """
        accepted = []
        duplicates = []
        try:
            # We are using sqlite3 connection context manager which automatically commits/rolls back
            with self.conn:
                for e in events:
                    cursor = self.conn.cursor()
                    cursor.execute(
                        """
                        INSERT OR IGNORE INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata, provider, model, reasoning_tokens)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            e["id"], e["session_id"], e.get("parent_id"), e["type"], e["timestamp"],
                            e.get("duration_ms"), e.get("tokens_in"), e.get("tokens_out"),
                            json.dumps(e.get("metadata") or {}),
                            e.get("provider", "anthropic"), e.get("model"), e.get("reasoning_tokens")
                        )
                    )
                    if cursor.rowcount > 0:
                        accepted.append(e["id"])
                        # Update/insert session_status liveness info
                        self.conn.execute(
                            """
                            INSERT INTO session_status (session_id, started_at, last_event_at, ended_at)
                            VALUES (?, ?, ?, NULL)
                            ON CONFLICT(session_id) DO UPDATE SET
                            last_event_at = MAX(last_event_at, excluded.last_event_at);
                            """,
                            (e["session_id"], e["timestamp"], e["timestamp"])
                        )
                    else:
                        duplicates.append(e["id"])
            return {"accepted": accepted, "duplicates": duplicates}
        except Exception as e:
            raise DatabaseError(f"Failed to insert events batch: {e}")

    def insert_file_relevance_batch(self, rows: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """
        Idempotently inserts a batch of file_relevance records inside a single transaction.
        """
        accepted = []
        duplicates = []
        try:
            with self.conn:
                for r in rows:
                    cursor = self.conn.cursor()
                    cursor.execute(
                        """
                        INSERT OR IGNORE INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            r["id"], r["session_id"], r["event_id"], r["file_path"], r["tokens_cost"],
                            r["symbol_overlap_score"], r["embedding_similarity_score"], r["relevance_score"],
                            1 if r["is_wasted"] else 0
                        )
                    )
                    if cursor.rowcount > 0:
                        accepted.append(r["id"])
                    else:
                        duplicates.append(r["id"])
            return {"accepted": accepted, "duplicates": duplicates}
        except Exception as e:
            raise DatabaseError(f"Failed to insert file relevance batch: {e}")

    def end_session(self, session_id: str, ended_at: int) -> None:
        """
        Marks a session as finished by updating/inserting ends metadata in session_status table.
        """
        try:
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO session_status (session_id, started_at, last_event_at, ended_at)
                    VALUES (?, ?, ?, ?)
                    ON CONFLICT(session_id) DO UPDATE SET
                    ended_at = excluded.ended_at;
                    """,
                    (session_id, ended_at, ended_at, ended_at)
                )
        except Exception as e:
            raise DatabaseError(f"Failed to end session: {e}")

    def get_session_file_relevance_raw(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Retrieves raw list of file_relevance records for a given session.
        """
        query = """
            SELECT id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted
            FROM file_relevance
            WHERE session_id = ?;
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
        except Exception as e:
            raise DatabaseError(f"Failed to query raw file relevance for session '{session_id}': {e}")

    def session_exists(self, session_id: str) -> bool:
        """
        Checks if a session exists in the database.
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute("SELECT 1 FROM events WHERE session_id = ? LIMIT 1;", (session_id,))
            return cursor.fetchone() is not None
        except Exception as e:
            raise DatabaseError(f"Failed to check session existence: {e}")

    def add_bookmark(self, bookmark_id: str, session_id: str, event_id: str, note: str, created_at: int) -> Dict[str, Any]:
        """
        Creates a new bookmark.
        """
        try:
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO bookmarks (id, session_id, event_id, note, created_at)
                    VALUES (?, ?, ?, ?, ?);
                    """,
                    (bookmark_id, session_id, event_id, note, created_at)
                )
            return {
                "id": bookmark_id,
                "session_id": session_id,
                "event_id": event_id,
                "note": note,
                "created_at": created_at
            }
        except Exception as e:
            raise DatabaseError(f"Failed to add bookmark: {e}")

    def get_bookmarks(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Retrieves all bookmarks for a session, ordered by created_at.
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(
                """
                SELECT id, session_id, event_id, note, created_at
                FROM bookmarks
                WHERE session_id = ?
                ORDER BY created_at ASC;
                """,
                (session_id,)
            )
            rows = cursor.fetchall()
            return [dict(row) for row in rows]
        except Exception as e:
            raise DatabaseError(f"Failed to get bookmarks: {e}")

    def delete_bookmark(self, bookmark_id: str) -> bool:
        """
        Deletes a bookmark by ID. Returns True if deleted, False if not found.
        """
        try:
            with self.conn:
                cursor = self.conn.cursor()
                cursor.execute("DELETE FROM bookmarks WHERE id = ?;", (bookmark_id,))
                return cursor.rowcount > 0
        except Exception as e:
            raise DatabaseError(f"Failed to delete bookmark: {e}")

    def event_belongs_to_session(self, event_id: str, session_id: str) -> bool:
        """
        Checks if an event_id belongs to a given session_id.
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(
                "SELECT 1 FROM events WHERE id = ? AND session_id = ? LIMIT 1;",
                (event_id, session_id)
            )
            return cursor.fetchone() is not None
        except Exception as e:
            raise DatabaseError(f"Failed to check event ownership: {e}")

    def get_session_events(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Retrieves all events for a session, ordered by timestamp ascending.
        """
        query = """
            SELECT id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata, provider, model, reasoning_tokens
            FROM events
            WHERE session_id = ?
            ORDER BY timestamp ASC;
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            rows = cursor.fetchall()
            result = []
            for row in rows:
                row_dict = dict(row)
                if isinstance(row_dict.get("metadata"), str):
                    try:
                        row_dict["metadata"] = json.loads(row_dict["metadata"])
                    except Exception:
                        row_dict["metadata"] = {}
                elif row_dict.get("metadata") is None:
                    row_dict["metadata"] = {}
                result.append(row_dict)
            return result
        except Exception as e:
            raise DatabaseError(f"Failed to query events for session '{session_id}': {e}")

    def get_session_last_event_at(self, session_id: str) -> Optional[int]:
        """
        Returns the last_event_at timestamp for a session.
        """
        query = """
            SELECT COALESCE(ss.last_event_at, MAX(e.timestamp)) as last_event_at
            FROM events e
            LEFT JOIN session_status ss ON e.session_id = ss.session_id
            WHERE e.session_id = ?;
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            row = cursor.fetchone()
            return row["last_event_at"] if row else None
        except Exception as e:
            raise DatabaseError(f"Failed to query last_event_at for session '{session_id}': {e}")

    def get_waste_findings(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Retrieves cached waste findings for a session.
        Sorted by severity (high > medium > low) and estimated_wasted_tokens DESC.
        """
        query = """
            SELECT id, session_id, rule_id, severity, title, description, related_event_ids, estimated_wasted_tokens, suggestion, computed_at
            FROM waste_findings
            WHERE session_id = ?;
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            rows = cursor.fetchall()
            findings = []
            for row in rows:
                d = dict(row)
                if isinstance(d.get("related_event_ids"), str):
                    try:
                        d["related_event_ids"] = json.loads(d["related_event_ids"])
                    except Exception:
                        d["related_event_ids"] = []
                findings.append(d)
            
            severity_weights = {"high": 3, "medium": 2, "low": 1}
            findings.sort(
                key=lambda f: (severity_weights.get(f.get("severity", "low"), 0), f.get("estimated_wasted_tokens", 0)),
                reverse=True
            )
            return findings
        except Exception as e:
            raise DatabaseError(f"Failed to get waste findings: {e}")

    def get_waste_findings_computed_at(self, session_id: str) -> Optional[int]:
        """
        Returns the max computed_at timestamp of waste findings for a session.
        """
        query = "SELECT MAX(computed_at) as computed_at FROM waste_findings WHERE session_id = ?;"
        try:
            cursor = self.conn.cursor()
            cursor.execute(query, (session_id,))
            row = cursor.fetchone()
            return row["computed_at"] if row and row["computed_at"] is not None else None
        except Exception as e:
            raise DatabaseError(f"Failed to get waste findings timestamp: {e}")

    def save_waste_findings(self, session_id: str, findings: List[Dict[str, Any]], computed_at: int) -> None:
        """
        Deletes old waste findings for session_id and inserts the new findings array.
        """
        try:
            with self.conn:
                self.conn.execute("DELETE FROM waste_findings WHERE session_id = ?;", (session_id,))
                for f in findings:
                    related_ids = f.get("related_event_ids", [])
                    related_ids_json = json.dumps(related_ids) if isinstance(related_ids, list) else related_ids
                    self.conn.execute(
                        """
                        INSERT INTO waste_findings (
                            id, session_id, rule_id, severity, title, description,
                            related_event_ids, estimated_wasted_tokens, suggestion, computed_at
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);
                        """,
                        (
                            f.get("id"),
                            session_id,
                            f.get("rule_id"),
                            f.get("severity"),
                            f.get("title"),
                            f.get("description"),
                            related_ids_json,
                            f.get("estimated_wasted_tokens", 0),
                            f.get("suggestion"),
                            computed_at
                        )
                    )
        except Exception as e:
            raise DatabaseError(f"Failed to save waste findings: {e}")

    def add_optimization_plan(
        self,
        plan_id: str,
        session_id: str,
        token_budget: int,
        compress_with_llm: bool,
        plan_json: str,
        estimated_token_savings: int,
        estimated_cost_savings_usd: float,
        created_at: int
    ) -> Dict[str, Any]:
        """
        Inserts a generated optimization plan into optimization_plans.
        """
        try:
            with self.conn:
                self.conn.execute(
                    """
                    INSERT INTO optimization_plans (
                        id, session_id, token_budget, compress_with_llm,
                        plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?);
                    """,
                    (
                        plan_id,
                        session_id,
                        token_budget,
                        1 if compress_with_llm else 0,
                        plan_json,
                        estimated_token_savings,
                        estimated_cost_savings_usd,
                        created_at
                    )
                )
            return {
                "id": plan_id,
                "session_id": session_id,
                "token_budget": token_budget,
                "compress_with_llm": compress_with_llm,
                "plan_json": plan_json,
                "estimated_token_savings": estimated_token_savings,
                "estimated_cost_savings_usd": estimated_cost_savings_usd,
                "created_at": created_at
            }
        except Exception as e:
            raise DatabaseError(f"Failed to save optimization plan: {e}")

    def list_optimization_plans(self, session_id: str) -> List[Dict[str, Any]]:
        """
        Lists all optimization plans generated for a session, ordered by created_at DESC.
        Returns summary fields only.
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(
                """
                SELECT id, session_id, token_budget, compress_with_llm, 
                       estimated_token_savings, estimated_cost_savings_usd, created_at
                FROM optimization_plans
                WHERE session_id = ?
                ORDER BY created_at DESC;
                """,
                (session_id,)
            )
            rows = cursor.fetchall()
            return [
                {
                    "id": r["id"],
                    "session_id": r["session_id"],
                    "token_budget": r["token_budget"],
                    "compress_with_llm": bool(r["compress_with_llm"]),
                    "estimated_token_savings": r["estimated_token_savings"],
                    "estimated_cost_savings_usd": r["estimated_cost_savings_usd"],
                    "created_at": r["created_at"]
                }
                for r in rows
            ]
        except Exception as e:
            raise DatabaseError(f"Failed to query optimization plans list: {e}")

    def get_optimization_plan(self, plan_id: str) -> Optional[Dict[str, Any]]:
        """
        Retrieves the complete optimization plan details by plan_id.
        """
        try:
            cursor = self.conn.cursor()
            cursor.execute(
                """
                SELECT id, session_id, token_budget, compress_with_llm, plan_json,
                       estimated_token_savings, estimated_cost_savings_usd, created_at
                FROM optimization_plans
                WHERE id = ?;
                """,
                (plan_id,)
            )
            r = cursor.fetchone()
            if not r:
                return None
            return {
                "id": r["id"],
                "session_id": r["session_id"],
                "token_budget": r["token_budget"],
                "compress_with_llm": bool(r["compress_with_llm"]),
                "plan_json": r["plan_json"],
                "estimated_token_savings": r["estimated_token_savings"],
                "estimated_cost_savings_usd": r["estimated_cost_savings_usd"],
                "created_at": r["created_at"]
            }
        except Exception as e:
            raise DatabaseError(f"Failed to retrieve optimization plan: {e}")



    def get_pricing(self, provider: str, model: Optional[str], timestamp: int) -> Dict[str, Any]:
        cursor = self.conn.cursor()
        if model:
            cursor.execute(
                """
                SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
                FROM provider_pricing
                WHERE provider = ? AND model = ? AND effective_from <= ?
                ORDER BY effective_from DESC
                LIMIT 1;
                """,
                (provider, model, timestamp)
            )
            row = cursor.fetchone()
            if row:
                return dict(row)

        cursor.execute(
            """
            SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
            FROM provider_pricing
            WHERE provider = ? AND model = 'default' AND effective_from <= ?
            ORDER BY effective_from DESC
            LIMIT 1;
            """,
            (provider, timestamp)
        )
        row = cursor.fetchone()
        if row:
            return dict(row)

        fallback_rate = getattr(settings, "default_unknown_provider_cost_per_million", 0.0)
        return {
            "input_price_per_million": fallback_rate,
            "output_price_per_million": fallback_rate,
            "reasoning_price_per_million": fallback_rate
        }

    def get_providers_pricing(self) -> List[Dict[str, Any]]:
        cursor = self.conn.cursor()
        cursor.execute(
            """
            SELECT p1.provider, p1.model, p1.input_price_per_million, p1.output_price_per_million, p1.reasoning_price_per_million, p1.effective_from
            FROM provider_pricing p1
            INNER JOIN (
                SELECT provider, model, MAX(effective_from) as max_effective
                FROM provider_pricing
                GROUP BY provider, model
            ) p2 ON p1.provider = p2.provider AND p1.model = p2.model AND p1.effective_from = p2.max_effective;
            """
        )
        rows = cursor.fetchall()
        return [dict(row) for row in rows]

    def get_session_first_prompt_metadata(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Gets the metadata of the first PromptStarted event for a session."""
        cursor = self.conn.cursor()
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
        if row and row["metadata"]:
            meta = row["metadata"]
            if isinstance(meta, str):
                return json.loads(meta)
            return dict(meta)
        return None



def get_repository():
    """FastAPI dependency to provide a SessionRepository instances."""
    conn = get_db_connection()
    try:
        yield SessionRepository(conn)
    finally:
        conn.close()

