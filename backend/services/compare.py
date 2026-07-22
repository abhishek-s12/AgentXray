from typing import Dict, Any, List
from config import settings

def compare_sessions(session_id_a: str, session_id_b: str, repo) -> Dict[str, Any]:
    """
    Compares two sessions on tokens, cost, wasted percentage, and file overlaps.
    Raises KeyError if either session does not exist.
    """
    if not repo.session_exists(session_id_a):
        raise KeyError(session_id_a)
    if not repo.session_exists(session_id_b):
        raise KeyError(session_id_b)

    def get_session_stats(sid: str):
        cursor = repo.conn.cursor()
        
        # Query event sums and time boundaries
        cursor.execute(
            """
            SELECT 
                MIN(e.timestamp) as started_at,
                COALESCE(
                    ss.ended_at,
                    CASE 
                        WHEN SUM(CASE WHEN e.type = 'ResponseFinished' THEN 1 ELSE 0 END) > 0 
                        THEN MAX(e.timestamp) 
                        ELSE NULL 
                    END
                ) as ended_at,
                COALESCE(SUM(e.tokens_in), 0) as tokens_in,
                COALESCE(SUM(e.tokens_out), 0) as tokens_out,
                COALESCE(
                    (SELECT provider FROM events e2 WHERE e2.session_id = e.session_id ORDER BY e2.timestamp ASC, e2.id ASC LIMIT 1),
                    'anthropic'
                ) as provider,
                (SELECT model FROM events e3 WHERE e3.session_id = e.session_id AND e3.model IS NOT NULL ORDER BY e3.timestamp ASC, e3.id ASC LIMIT 1) as model
            FROM events e
            LEFT JOIN session_status ss ON e.session_id = ss.session_id
            WHERE e.session_id = ?
            GROUP BY e.session_id;
            """,
            (sid,)
        )
        row = cursor.fetchone()
        if not row:
            raise KeyError(sid)

        # Query relevance sums
        cursor.execute(
            """
            SELECT 
                COUNT(DISTINCT file_path) as file_count,
                COALESCE(SUM(tokens_cost), 0) as total_tokens_cost,
                COALESCE(SUM(CASE WHEN is_wasted = 1 THEN tokens_cost ELSE 0 END), 0) as wasted_tokens_cost
            FROM file_relevance
            WHERE session_id = ?;
            """,
            (sid,)
        )
        rel_row = cursor.fetchone()
        
        t_in = row["tokens_in"]
        t_out = row["tokens_out"]
        total_tokens = t_in + t_out
        
        wasted_pct = 0.0
        total_cost = rel_row["total_tokens_cost"]
        wasted_cost = rel_row["wasted_tokens_cost"]
        if total_cost > 0:
            wasted_pct = (wasted_cost / total_cost) * 100.0

        # Query token-bearing events of the session for cost calculation
        cursor.execute(
            """
            SELECT provider, model, timestamp, 
                   COALESCE(tokens_in, 0) as tokens_in, 
                   COALESCE(tokens_out, 0) as tokens_out, 
                   COALESCE(reasoning_tokens, 0) as reasoning_tokens
            FROM events
            WHERE session_id = ? AND (tokens_in > 0 OR tokens_out > 0)
            """,
            (sid,)
        )
        evt_rows = cursor.fetchall()
        from services.cost_calculator import get_cost
        est_cost = sum(
            get_cost(
                repo.conn,
                er["provider"],
                er["model"],
                er["timestamp"],
                er["tokens_in"],
                er["tokens_out"],
                er["reasoning_tokens"]
            )
            for er in evt_rows
        )
        
        duration = 0
        if row["ended_at"] is not None and row["started_at"] is not None:
            duration = max(0, row["ended_at"] - row["started_at"])

        return {
            "session_id": sid,
            "total_tokens": total_tokens,
            "wasted_context_pct": round(wasted_pct, 2),
            "estimated_cost_usd": round(est_cost, 6),
            "file_count": rel_row["file_count"],
            "duration_ms": duration,
            "provider": row["provider"],
            "model": row["model"]
        }

    # Get stats for both
    stats_a = get_session_stats(session_id_a)
    stats_b = get_session_stats(session_id_b)

    # Get files overlap
    cursor = repo.conn.cursor()
    cursor.execute("SELECT DISTINCT file_path FROM file_relevance WHERE session_id = ?;", (session_id_a,))
    files_a = {r["file_path"] for r in cursor.fetchall()}

    cursor.execute("SELECT DISTINCT file_path FROM file_relevance WHERE session_id = ?;", (session_id_b,))
    files_b = {r["file_path"] for r in cursor.fetchall()}

    shared_files = sorted(list(files_a & files_b))
    only_in_first = sorted(list(files_a - files_b))
    only_in_second = sorted(list(files_b - files_a))

    # Compute deltas: session_b (second) - session_a (first)
    tokens_diff = stats_b["total_tokens"] - stats_a["total_tokens"]
    cost_diff_usd = round(stats_b["estimated_cost_usd"] - stats_a["estimated_cost_usd"], 6)
    wasted_pct_diff = round(stats_b["wasted_context_pct"] - stats_a["wasted_context_pct"], 2)

    return {
        "sessions": [stats_a, stats_b],
        "file_overlap": {
            "shared_files": shared_files,
            "only_in_first": only_in_first,
            "only_in_second": only_in_second
        },
        "deltas": {
            "tokens_diff": tokens_diff,
            "cost_diff_usd": cost_diff_usd,
            "wasted_pct_diff": wasted_pct_diff
        }
    }
