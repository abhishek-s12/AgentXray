import json
import time
from typing import List, Dict, Any, Optional
from psycopg_pool import ConnectionPool
from psycopg.rows import dict_row
from config import settings
from db.base import StorageBackend
from db.sqlite_backend import SessionNotFoundError, DatabaseError

class PostgresBackend(StorageBackend):
    PLUGIN_API_VERSION = "1.0"
    """
    PostgreSQL storage backend implementation using psycopg (v3) with ConnectionPool.
    Converts SQLite syntax (e.g. ? placeholders, local MAX functions) to Postgres native constructs.
    """

    def __init__(self, dsn: str):
        # Initialize connection pool with minimum 1 and maximum 10 active connections
        self.pool = ConnectionPool(
            conninfo=dsn,
            min_size=1,
            max_size=10,
            open=True,
            configure=lambda conn: conn.execute("SET timezone TO 'UTC';")
        )

    def close(self) -> None:
        """Closes the connection pool."""
        self.pool.close()

    def check_health(self) -> bool:
        """Pings the database to verify active connection."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT 1;")
                    cur.fetchone()
                    return True
        except Exception:
            return False

    def session_exists(self, session_id: str) -> bool:
        """Checks if a session exists in the events table."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("SELECT 1 FROM events WHERE session_id = %s LIMIT 1;", (session_id,))
                    return cur.fetchone() is not None
        except Exception as e:
            raise DatabaseError(f"Failed to check session existence: {e}")

    def list_sessions(self, limit: int = 50, offset: int = 0, provider: Optional[str] = None) -> List[Dict[str, Any]]:
        """Lists all sessions with summary statistics. Sorted by started_at descending."""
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
                    (SELECT COALESCE(SUM(fr.tokens_cost), 0) FROM file_relevance fr WHERE fr.session_id = e.session_id AND fr.is_wasted = TRUE) as wasted_tokens_cost,
                    COALESCE(
                        (SELECT provider FROM events e2 WHERE e2.session_id = e.session_id ORDER BY e2.timestamp ASC, e2.id ASC LIMIT 1),
                        'anthropic'
                    ) as provider
                FROM events e
                LEFT JOIN session_status ss ON e.session_id = ss.session_id
                GROUP BY e.session_id, ss.ended_at, ss.last_event_at
            ) sub
            WHERE (%s IS NULL OR provider = %s)
            ORDER BY started_at DESC
            LIMIT %s OFFSET %s;
        """
        try:
            sessions = []
            now_ms = int(time.time() * 1000)

            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(query, (provider, provider, limit, offset))
                    rows = cur.fetchall()

                    session_ids = [row["session_id"] for row in rows]
                    session_costs = {}
                    if session_ids:
                        placeholders = ",".join(["%s"] * len(session_ids))
                        events_query = f"""
                            SELECT session_id, provider, model, timestamp, 
                                   COALESCE(tokens_in, 0) as tokens_in, 
                                   COALESCE(tokens_out, 0) as tokens_out, 
                                   COALESCE(reasoning_tokens, 0) as reasoning_tokens
                            FROM events
                            WHERE session_id IN ({placeholders}) AND (tokens_in > 0 OR tokens_out > 0)
                        """
                        cur.execute(events_query, session_ids)
                        event_rows = cur.fetchall()

                        from services.cost_calculator import get_cost
                        for er in event_rows:
                            sid = er["session_id"]
                            evt_cost = get_cost(
                                self,
                                er["provider"],
                                er["model"],
                                er["timestamp"],
                                er["tokens_in"],
                                er["tokens_out"],
                                er["reasoning_tokens"]
                            )
                            session_costs[sid] = session_costs.get(sid, 0.0) + evt_cost

                    for row in rows:
                        total_cost = row["total_tokens_cost"]
                        wasted_cost = row["wasted_tokens_cost"]

                        wasted_pct = 0.0
                        if total_cost > 0:
                            wasted_pct = float(wasted_cost) / float(total_cost) * 100.0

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
                            "total_tokens_in": row["total_tokens_in"],
                            "total_tokens_out": row["total_tokens_out"],
                            "file_count": row["file_count"],
                            "wasted_context_pct": round(wasted_pct, 2),
                            "estimated_cost_usd": round(session_costs.get(row["session_id"], 0.0), 6),
                            "provider": row["provider"]
                        })
            return sessions
        except Exception as e:
            raise DatabaseError(f"Failed to query sessions: {e}")

    def get_session_timeline(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all timeline events for a given session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata
                        FROM events
                        WHERE session_id = %s
                        ORDER BY timestamp ASC, id ASC;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    result = []
                    for row in rows:
                        meta = row["metadata"]
                        if isinstance(meta, str):
                            meta = json.loads(meta)
                        result.append({
                            "id": row["id"],
                            "session_id": row["session_id"],
                            "parent_id": row["parent_id"],
                            "type": row["type"],
                            "timestamp": row["timestamp"],
                            "duration_ms": row["duration_ms"],
                            "tokens_in": row["tokens_in"],
                            "tokens_out": row["tokens_out"],
                            "metadata": meta or {}
                        })
                    return result
        except Exception as e:
            raise DatabaseError(f"Failed to query timeline: {e}")

    def get_session_files(self, session_id: str, sort_by: str = "tokens_cost", order: str = "desc") -> List[Dict[str, Any]]:
        """Returns file relevance metrics sorted by criteria."""
        if sort_by not in ("tokens_cost", "relevance_score"):
            sort_by = "tokens_cost"
        direction = "DESC" if order.lower() == "desc" else "ASC"

        query = f"""
            SELECT file_path, relevance_score, tokens_cost, symbol_overlap_score, embedding_similarity_score, is_wasted
            FROM file_relevance
            WHERE session_id = %s
            ORDER BY {sort_by} {direction};
        """
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(query, (session_id,))
                    rows = cur.fetchall()
                    return [
                        {
                            "file_path": r["file_path"],
                            "relevance_score": r["relevance_score"],
                            "tokens_cost": r["tokens_cost"],
                            "symbol_overlap_score": r["symbol_overlap_score"],
                            "embedding_similarity_score": r["embedding_similarity_score"],
                            "is_wasted": bool(r["is_wasted"])
                        }
                        for r in rows
                    ]
        except Exception as e:
            raise DatabaseError(f"Failed to query file relevance: {e}")

    def get_session_summary(self, session_id: str) -> Dict[str, Any]:
        """Calculates session summary stats (tokens, costs, wasted context, etc.)."""
        if not self.session_exists(session_id):
            raise SessionNotFoundError(session_id)

        tokens_query = """
            SELECT COALESCE(SUM(tokens_in), 0) as total_in, COALESCE(SUM(tokens_out), 0) as total_out
            FROM events
            WHERE session_id = %s;
        """
        relevance_query = """
            SELECT 
                COALESCE(SUM(tokens_cost), 0) as total_cost,
                COALESCE(SUM(CASE WHEN is_wasted = TRUE THEN tokens_cost ELSE 0 END), 0) as wasted_cost
            FROM file_relevance
            WHERE session_id = %s;
        """
        top_wasted_query = """
            SELECT file_path, tokens_cost, relevance_score
            FROM file_relevance
            WHERE session_id = %s AND is_wasted = TRUE
            ORDER BY tokens_cost DESC
            LIMIT 5;
        """
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(tokens_query, (session_id,))
                    t_row = cur.fetchone()
                    total_in = t_row["total_in"]
                    total_out = t_row["total_out"]

                    cur.execute(relevance_query, (session_id,))
                    r_row = cur.fetchone()
                    total_tokens_cost = r_row["total_cost"]
                    total_tokens_wasted = r_row["wasted_cost"]

                    cur.execute(top_wasted_query, (session_id,))
                    wasted_rows = cur.fetchall()
                    top_wasted_files = [
                        {
                            "file_path": r["file_path"],
                            "tokens_cost": r["tokens_cost"],
                            "relevance_score": r["relevance_score"]
                        }
                        for r in wasted_rows
                    ]

                    wasted_pct = 0.0
                    if total_tokens_cost > 0:
                        wasted_pct = float(total_tokens_wasted) / float(total_tokens_cost) * 100.0

                    cur.execute(
                        """
                        SELECT provider, model, timestamp, 
                               COALESCE(tokens_in, 0) as tokens_in, 
                               COALESCE(tokens_out, 0) as tokens_out, 
                               COALESCE(reasoning_tokens, 0) as reasoning_tokens
                        FROM events
                        WHERE session_id = %s AND (tokens_in > 0 OR tokens_out > 0)
                        """,
                        (session_id,)
                    )
                    event_rows = cur.fetchall()

                    from services.cost_calculator import get_cost
                    groups = {}
                    total_est_cost = 0.0
                    for er in event_rows:
                        prov = er["provider"]
                        mod = er["model"]
                        t_in = er["tokens_in"]
                        t_out = er["tokens_out"]
                        r_tokens = er["reasoning_tokens"]

                        evt_cost = get_cost(self, prov, mod, er["timestamp"], t_in, t_out, r_tokens)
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
                        "total_tokens": total_in + total_out,
                        "total_tokens_wasted": total_tokens_wasted,
                        "wasted_context_pct": round(wasted_pct, 2),
                        "top_wasted_files": top_wasted_files,
                        "estimated_cost_usd": round(total_est_cost, 6),
                        "cost_by_provider": cost_by_provider
                    }
        except Exception as e:
            raise DatabaseError(f"Failed to query summary: {e}")

    def insert_events_batch(self, events: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """Idempotently inserts a batch of events inside a single transaction."""
        accepted = []
        duplicates = []
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    for e in events:
                        meta = json.dumps(e.get("metadata") or {})
                        cur.execute(
                            """
                            INSERT INTO events (
                                id, session_id, parent_id, type, timestamp, 
                                duration_ms, tokens_in, tokens_out, metadata, 
                                provider, model, reasoning_tokens
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s)
                            ON CONFLICT (id) DO NOTHING;
                            """,
                            (
                                e["id"], e["session_id"], e.get("parent_id"), e["type"], e["timestamp"],
                                e.get("duration_ms"), e.get("tokens_in"), e.get("tokens_out"),
                                meta,
                                e.get("provider", "anthropic"), e.get("model"), e.get("reasoning_tokens")
                            )
                        )
                        if cur.rowcount > 0:
                            accepted.append(e["id"])
                            # Postgres scalar MAX equivalent is GREATEST
                            cur.execute(
                                """
                                INSERT INTO session_status (session_id, started_at, last_event_at, ended_at)
                                VALUES (%s, %s, %s, NULL)
                                ON CONFLICT(session_id) DO UPDATE SET
                                last_event_at = GREATEST(session_status.last_event_at, EXCLUDED.last_event_at);
                                """,
                                (e["session_id"], e["timestamp"], e["timestamp"])
                            )
                        else:
                            duplicates.append(e["id"])
                # The psycopg connection handles committing outside autocommit mode
                conn.commit()
            return {"accepted": accepted, "duplicates": duplicates}
        except Exception as e:
            raise DatabaseError(f"Failed to insert events batch: {e}")

    def insert_file_relevance_batch(self, rows: List[Dict[str, Any]]) -> Dict[str, List[str]]:
        """Idempotently inserts a batch of file_relevance records."""
        accepted = []
        duplicates = []
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    for r in rows:
                        cur.execute(
                            """
                            INSERT INTO file_relevance (
                                id, session_id, event_id, file_path, tokens_cost, 
                                symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s)
                            ON CONFLICT (id) DO NOTHING;
                            """,
                            (
                                r["id"], r["session_id"], r["event_id"], r["file_path"], r["tokens_cost"],
                                r["symbol_overlap_score"], r["embedding_similarity_score"], r["relevance_score"],
                                bool(r["is_wasted"])
                            )
                        )
                        if cur.rowcount > 0:
                            accepted.append(r["id"])
                        else:
                            duplicates.append(r["id"])
                conn.commit()
            return {"accepted": accepted, "duplicates": duplicates}
        except Exception as e:
            raise DatabaseError(f"Failed to insert file relevance batch: {e}")

    def end_session(self, session_id: str, ended_at: int) -> None:
        """Sets the ended_at timestamp for a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        UPDATE session_status
                        SET ended_at = %s
                        WHERE session_id = %s;
                        """,
                        (ended_at, session_id)
                    )
                conn.commit()
        except Exception as e:
            raise DatabaseError(f"Failed to end session: {e}")

    def get_session_file_relevance_raw(self, session_id: str) -> List[Dict[str, Any]]:
        """Fetches raw relevance metrics rows."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT file_path, relevance_score, tokens_cost, symbol_overlap_score, embedding_similarity_score, is_wasted
                        FROM file_relevance
                        WHERE session_id = %s;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    return [
                        {
                            "file_path": r["file_path"],
                            "relevance_score": r["relevance_score"],
                            "tokens_cost": r["tokens_cost"],
                            "symbol_overlap_score": r["symbol_overlap_score"],
                            "embedding_similarity_score": r["embedding_similarity_score"],
                            "is_wasted": bool(r["is_wasted"])
                        }
                        for r in rows
                    ]
        except Exception as e:
            raise DatabaseError(f"Failed to fetch raw file relevance: {e}")

    def add_bookmark(self, bookmark_id: str, session_id: str, event_id: str, note: str, created_at: int) -> Dict[str, Any]:
        """Inserts a new event bookmark."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO bookmarks (id, session_id, event_id, note, created_at)
                        VALUES (%s, %s, %s, %s, %s)
                        ON CONFLICT (id) DO NOTHING;
                        """,
                        (bookmark_id, session_id, event_id, note, created_at)
                    )
                conn.commit()
            return {
                "id": bookmark_id,
                "session_id": session_id,
                "event_id": event_id,
                "note": note,
                "created_at": created_at
            }
        except Exception as e:
            raise DatabaseError(f"Failed to save bookmark: {e}")

    def get_bookmarks(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all bookmarks associated with a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, event_id, note, created_at
                        FROM bookmarks
                        WHERE session_id = %s
                        ORDER BY created_at ASC;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    return [dict(row) for row in rows]
        except Exception as e:
            raise DatabaseError(f"Failed to retrieve bookmarks: {e}")

    def delete_bookmark(self, bookmark_id: str) -> bool:
        """Deletes a bookmark by ID."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        DELETE FROM bookmarks
                        WHERE id = %s;
                        """,
                        (bookmark_id,)
                    )
                    deleted = cur.rowcount > 0
                conn.commit()
            return deleted
        except Exception as e:
            raise DatabaseError(f"Failed to delete bookmark: {e}")

    def event_belongs_to_session(self, event_id: str, session_id: str) -> bool:
        """Checks if a given event_id is associated with the session_id."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT 1 FROM events
                        WHERE id = %s AND session_id = %s;
                        """,
                        (event_id, session_id)
                    )
                    return cur.fetchone() is not None
        except Exception as e:
            raise DatabaseError(f"Failed to verify event owner: {e}")

    def get_session_events(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns all events for a session, sorted by timestamp ascending."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata, provider, model, reasoning_tokens
                        FROM events
                        WHERE session_id = %s
                        ORDER BY timestamp ASC, id ASC;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    result = []
                    for r in rows:
                        meta = r["metadata"]
                        if isinstance(meta, str):
                            meta = json.loads(meta)
                        result.append({
                            "id": r["id"],
                            "session_id": r["session_id"],
                            "parent_id": r["parent_id"],
                            "type": r["type"],
                            "timestamp": r["timestamp"],
                            "duration_ms": r["duration_ms"],
                            "tokens_in": r["tokens_in"],
                            "tokens_out": r["tokens_out"],
                            "metadata": meta or {},
                            "provider": r["provider"],
                            "model": r["model"],
                            "reasoning_tokens": r["reasoning_tokens"]
                        })
                    return result
        except Exception as e:
            raise DatabaseError(f"Failed to retrieve session events: {e}")

    def get_session_last_event_at(self, session_id: str) -> Optional[int]:
        """Gets timestamp of last event processed for a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT timestamp
                        FROM events
                        WHERE session_id = %s
                        ORDER BY timestamp DESC, id DESC
                        LIMIT 1;
                        """,
                        (session_id,)
                    )
                    row = cur.fetchone()
                    return row[0] if row else None
        except Exception as e:
            raise DatabaseError(f"Failed to get last event timestamp: {e}")

    def get_waste_findings(self, session_id: str) -> List[Dict[str, Any]]:
        """Returns cached waste findings for a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, rule_id, severity, title, description, related_event_ids, estimated_wasted_tokens, suggestion, computed_at
                        FROM waste_findings
                        WHERE session_id = %s;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    result = []
                    for r in rows:
                        ids = r["related_event_ids"]
                        if isinstance(ids, str):
                            ids = json.loads(ids)
                        result.append({
                            "id": r["id"],
                            "session_id": r["session_id"],
                            "rule_id": r["rule_id"],
                            "severity": r["severity"],
                            "title": r["title"],
                            "description": r["description"],
                            "related_event_ids": ids or [],
                            "estimated_wasted_tokens": r["estimated_wasted_tokens"],
                            "suggestion": r["suggestion"],
                            "computed_at": r["computed_at"]
                        })
                    return result
        except Exception as e:
            raise DatabaseError(f"Failed to query waste findings: {e}")

    def get_waste_findings_computed_at(self, session_id: str) -> Optional[int]:
        """Gets timestamp when waste findings were last computed."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        SELECT computed_at
                        FROM waste_findings
                        WHERE session_id = %s
                        LIMIT 1;
                        """,
                        (session_id,)
                    )
                    row = cur.fetchone()
                    return row[0] if row else None
        except Exception as e:
            raise DatabaseError(f"Failed to query waste findings timestamp: {e}")

    def save_waste_findings(self, session_id: str, findings: List[Dict[str, Any]], computed_at: int) -> None:
        """Caches computed waste findings for a session."""
        import uuid
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute("DELETE FROM waste_findings WHERE session_id = %s;", (session_id,))
                    for f in findings:
                        fid = str(uuid.uuid4())
                        ids = json.dumps(f.get("related_event_ids") or [])
                        cur.execute(
                            """
                            INSERT INTO waste_findings (
                                id, session_id, rule_id, severity, title, 
                                description, related_event_ids, estimated_wasted_tokens, 
                                suggestion, computed_at
                            ) VALUES (%s, %s, %s, %s, %s, %s, %s::jsonb, %s, %s, %s);
                            """,
                            (
                                fid, session_id, f["rule_id"], f["severity"], f["title"],
                                f["description"], ids, f["estimated_wasted_tokens"],
                                f["suggestion"], computed_at
                            )
                        )
                conn.commit()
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
        """Saves a context optimization plan."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        INSERT INTO optimization_plans (
                            id, session_id, token_budget, compress_with_llm,
                            plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at
                        ) VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s);
                        """,
                        (
                            plan_id, session_id, token_budget, compress_with_llm,
                            plan_json, estimated_token_savings, estimated_cost_savings_usd, created_at
                        )
                    )
                conn.commit()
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
        """Lists metadata of optimization plans for a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, token_budget, compress_with_llm, estimated_token_savings, estimated_cost_savings_usd, created_at
                        FROM optimization_plans
                        WHERE session_id = %s
                        ORDER BY created_at DESC;
                        """,
                        (session_id,)
                    )
                    rows = cur.fetchall()
                    return [dict(row) for row in rows]
        except Exception as e:
            raise DatabaseError(f"Failed to query optimization plans list: {e}")

    def get_optimization_plan(self, plan_id: str) -> Optional[Dict[str, Any]]:
        """Fetches detailed optimization plan by ID."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT id, session_id, token_budget, compress_with_llm, plan_json,
                               estimated_token_savings, estimated_cost_savings_usd, created_at
                        FROM optimization_plans
                        WHERE id = %s;
                        """,
                        (plan_id,)
                    )
                    r = cur.fetchone()
                    if not r:
                        return None
                    
                    p_json = r["plan_json"]
                    if isinstance(p_json, str):
                        p_json = json.loads(p_json)
                    elif isinstance(p_json, dict):
                        p_json = json.dumps(p_json) # keep string type as expected by schema

                    return {
                        "id": r["id"],
                        "session_id": r["session_id"],
                        "token_budget": r["token_budget"],
                        "compress_with_llm": bool(r["compress_with_llm"]),
                        "plan_json": p_json,
                        "estimated_token_savings": r["estimated_token_savings"],
                        "estimated_cost_savings_usd": r["estimated_cost_savings_usd"],
                        "created_at": r["created_at"]
                    }
        except Exception as e:
            raise DatabaseError(f"Failed to retrieve optimization plan: {e}")

    def get_providers_pricing(self) -> List[Dict[str, Any]]:
        """Fetches active provider model pricing rules."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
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
                    rows = cur.fetchall()
                    return [dict(row) for row in rows]
        except Exception as e:
            raise DatabaseError(f"Failed to retrieve provider pricing rules: {e}")

    def get_pricing(self, provider: str, model: Optional[str], timestamp: int) -> Dict[str, Any]:
        """Looks up pricing rule active for a model + provider at a given timestamp."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    if model:
                        cur.execute(
                            """
                            SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
                            FROM provider_pricing
                            WHERE provider = %s AND model = %s AND effective_from <= %s
                            ORDER BY effective_from DESC
                            LIMIT 1;
                            """,
                            (provider, model, timestamp)
                        )
                        row = cur.fetchone()
                        if row:
                            return dict(row)

                    cur.execute(
                        """
                        SELECT input_price_per_million, output_price_per_million, reasoning_price_per_million
                        FROM provider_pricing
                        WHERE provider = %s AND model = 'default' AND effective_from <= %s
                        ORDER BY effective_from DESC
                        LIMIT 1;
                        """,
                        (provider, timestamp)
                    )
                    row = cur.fetchone()
                    if row:
                        return dict(row)

                    fallback_rate = getattr(settings, "default_unknown_provider_cost_per_million", 0.0)
                    return {
                        "input_price_per_million": fallback_rate,
                        "output_price_per_million": fallback_rate,
                        "reasoning_price_per_million": fallback_rate
                    }
        except Exception as e:
            raise DatabaseError(f"Failed to resolve model pricing: {e}")

    def get_session_first_prompt_metadata(self, session_id: str) -> Optional[Dict[str, Any]]:
        """Gets the metadata of the first PromptStarted event for a session."""
        try:
            with self.pool.connection() as conn:
                with conn.cursor(row_factory=dict_row) as cur:
                    cur.execute(
                        """
                        SELECT metadata 
                        FROM events 
                        WHERE session_id = %s AND type = 'PromptStarted' 
                        ORDER BY timestamp ASC, id ASC 
                        LIMIT 1;
                        """,
                        (session_id,)
                    )
                    row = cur.fetchone()
                    if row and row["metadata"]:
                        meta = row["metadata"]
                        if isinstance(meta, str):
                            return json.loads(meta)
                        return dict(meta)
                    return None
        except Exception as e:
            raise DatabaseError(f"Failed to query first prompt metadata: {e}")
