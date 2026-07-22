import time
import json
from typing import Dict, Any, Optional
from db import SessionNotFoundError
from services.cost_calculator import get_cost

# Import all 7 stages
from services.optimization.intent import get_intent_stage
from services.optimization.dependency_analysis import analyze_dependencies
from services.optimization.file_ranking import rank_files
from services.optimization.context_planning import plan_context
from services.optimization.budget_allocation import allocate_budget
from services.optimization.compression import run_compression_stage
from services.optimization.validation import validate_optimization_plan

def run_optimization_pipeline(
    session_id: str,
    token_budget: int,
    compress_with_llm: bool = False,
    confirm: bool = False,
    conn = None,
    mock_files: Optional[Dict[str, str]] = None
) -> Dict[str, Any]:
    """
    Orchestrates the 7-stage optimization pipeline end-to-end.
    Returns the generated OptimizationPlan.
    """
    if conn is None:
        raise ValueError("A database connection 'conn' must be provided to the pipeline.")

    # 0. Check if session exists and load relevance rows
    if hasattr(conn, "session_exists"):
        if not conn.session_exists(session_id):
            raise SessionNotFoundError(session_id)
        file_relevance_rows = conn.get_session_file_relevance_raw(session_id)
    else:
        cursor = conn.cursor()
        cursor.execute("SELECT 1 FROM events WHERE session_id = ? LIMIT 1;", (session_id,))
        if not cursor.fetchone():
            raise SessionNotFoundError(session_id)

        # Fetch file relevance data from db
        cursor.execute(
            """
            SELECT file_path, relevance_score, tokens_cost, symbol_overlap_score, embedding_similarity_score, is_wasted
            FROM file_relevance
            WHERE session_id = ?;
            """,
            (session_id,)
        )
        rows = cursor.fetchall()
        file_relevance_rows = [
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

    # Stage 1: Intent Extraction
    intent_data = get_intent_stage(session_id, conn)

    # Stage 2: Dependency Analysis
    file_paths = [row["file_path"] for row in file_relevance_rows]
    dependency_graph = analyze_dependencies(file_paths, mock_files=mock_files)

    # Stage 3: File Ranking
    ranked_files = rank_files(file_relevance_rows, dependency_graph)

    # Stage 4: Context Planning
    planned_files = plan_context(ranked_files, dependency_graph)

    # Stage 5: Budget Allocation
    allocated_budget = allocate_budget(planned_files, token_budget)

    # Stage 6: Compression
    compressed_allocated = allocated_budget["compressed"]
    compressed_processed = run_compression_stage(
        compressed_allocated,
        compress_with_llm=compress_with_llm,
        confirm=confirm,
        mock_files=mock_files
    )
    # Replace the list with the fully processed one (containing summaries)
    allocated_budget["compressed"] = compressed_processed

    # Stage 7: Validation
    validate_optimization_plan(allocated_budget, token_budget)

    # Calculate Savings and Metrics
    original_total_tokens = sum(row["tokens_cost"] for row in file_relevance_rows)
    
    plan_total_tokens = (
        sum(f["tokens_cost"] for f in allocated_budget["included"]) +
        sum(f["estimated_compressed_tokens"] for f in allocated_budget["compressed"])
    )
    estimated_token_savings = original_total_tokens - plan_total_tokens

    # Fetch provider details from the session's first event to compute cost savings correctly
    if hasattr(conn, "get_session_events"):
        events = conn.get_session_events(session_id)
        first_evt = events[0] if events else None
    else:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT provider, model, timestamp 
            FROM events 
            WHERE session_id = ? 
            ORDER BY timestamp ASC, id ASC 
            LIMIT 1;
            """,
            (session_id,)
        )
        first_evt = cursor.fetchone()

    if first_evt:
        provider = first_evt["provider"] or "anthropic"
        model = first_evt["model"]
        timestamp = first_evt["timestamp"]
    else:
        provider = "anthropic"
        model = "default"
        timestamp = int(time.time() * 1000)

    # Compute savings
    original_cost = get_cost(conn, provider, model, timestamp, original_total_tokens, 0, 0)
    plan_cost = get_cost(conn, provider, model, timestamp, plan_total_tokens, 0, 0)
    estimated_cost_savings_usd = max(0.0, round(original_cost - plan_cost, 6))

    return {
        "session_id": session_id,
        "token_budget": token_budget,
        "compress_with_llm": compress_with_llm,
        "intent": intent_data,
        "dependency_graph": dependency_graph,
        "ranked_files": ranked_files,
        "included": allocated_budget["included"],
        "compressed": allocated_budget["compressed"],
        "excluded": allocated_budget["excluded"],
        "estimated_token_savings": estimated_token_savings,
        "estimated_cost_savings_usd": estimated_cost_savings_usd
    }
