import time
import json
import uuid
from fastapi import APIRouter, Depends, HTTPException, Query, Response
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from typing import List, Dict, Any, Optional

from db import StorageBackend, get_repository, SessionNotFoundError
from services.optimization.pipeline import run_optimization_pipeline
from services.optimization.dependency_analysis import analyze_dependencies
from services.optimization.file_ranking import rank_files
from services.optimization.context_planning import plan_context
from services.optimization.budget_allocation import allocate_budget
from services.cost_calculator import get_cost

router = APIRouter(tags=["optimization"])

class OptimizeRequest(BaseModel):
    token_budget: int = Field(..., gt=0, description="Token budget limit, must be greater than zero.")
    compress_with_llm: bool = False
    confirm: bool = False

class PlanSummaryOut(BaseModel):
    id: str
    session_id: str
    token_budget: int
    compress_with_llm: bool
    estimated_token_savings: int
    estimated_cost_savings_usd: float
    created_at: int

def calculate_dry_run_cost(session_id: str, token_budget: int, repo: StorageBackend) -> float:
    # 1. Fetch file relevance rows
    file_relevance_rows = repo.get_session_file_relevance_raw(session_id)
    
    # 2. Dependency Analysis
    file_paths = [row["file_path"] for row in file_relevance_rows]
    dependency_graph = analyze_dependencies(file_paths)
    
    # 3. File Ranking
    ranked_files = rank_files(file_relevance_rows, dependency_graph)
    
    # 4. Context Planning
    planned_files = plan_context(ranked_files, dependency_graph)
    
    # 5. Budget Allocation
    allocated_budget = allocate_budget(planned_files, token_budget)
    
    # Compress candidates
    compress_candidates = allocated_budget["compressed"]
    
    # Estimate cost using get_cost for Anthropic claude-3-5-sonnet-20241022
    total_cost = 0.0
    now_ms = int(time.time() * 1000)
    for c in compress_candidates:
        tokens_in = c.get("tokens_cost", 0)
        tokens_out = 200  # Assume average summary size of 200 tokens
        cost = get_cost(repo, "anthropic", "claude-3-5-sonnet-20241022", now_ms, tokens_in, tokens_out, 0)
        total_cost += cost
    return round(total_cost, 6)

@router.post("/sessions/{session_id}/optimize/analyze")
def run_optimization(
    session_id: str,
    payload: OptimizeRequest,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Runs the 7-stage context optimization pipeline for a session and saves the generated plan.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    # Required validation
    if payload.token_budget <= 0:
        raise HTTPException(status_code=400, detail="token_budget must be greater than zero.")

    # Two-step confirmation logic for LLM-based compression
    if payload.compress_with_llm and not payload.confirm:
        try:
            estimated_cost = calculate_dry_run_cost(session_id, payload.token_budget, repo)
            return {
                "dry_run": True,
                "estimated_api_cost_usd": estimated_cost,
                "message": "This operation will call the Anthropic API and cost money. Send confirm=true to proceed."
            }
        except Exception as e:
            raise HTTPException(status_code=500, detail=f"Failed to calculate dry-run cost: {e}")

    try:
        # Run pipeline
        plan = run_optimization_pipeline(
            session_id=session_id,
            token_budget=payload.token_budget,
            compress_with_llm=payload.compress_with_llm,
            confirm=payload.confirm,
            conn=repo
        )
        
        # Save to DB
        plan_id = str(uuid.uuid4())
        created_at = int(time.time() * 1000)
        plan_json = json.dumps(plan)
        
        repo.add_optimization_plan(
            plan_id=plan_id,
            session_id=session_id,
            token_budget=payload.token_budget,
            compress_with_llm=payload.compress_with_llm,
            plan_json=plan_json,
            estimated_token_savings=plan["estimated_token_savings"],
            estimated_cost_savings_usd=plan["estimated_cost_savings_usd"],
            created_at=created_at
        )
        
        # Return full plan plus metadata
        return {
            "id": plan_id,
            "created_at": created_at,
            **plan
        }
    except SessionNotFoundError:
        raise
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Optimization run failed: {e}")

@router.get("/sessions/{session_id}/optimize/plans", response_model=List[PlanSummaryOut])
def list_optimization_plans(
    session_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Lists metadata of all previously generated plans for a session, ordered by created_at DESC.
    """
    if not repo.session_exists(session_id):
        raise SessionNotFoundError(session_id)

    try:
        return repo.list_optimization_plans(session_id)
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to list plans: {e}")

@router.get("/optimize/plans/{plan_id}")
def get_optimization_plan_details(
    plan_id: str,
    repo: StorageBackend = Depends(get_repository)
):
    """
    Retrieves full details of a specific optimization plan by ID.
    """
    plan_record = repo.get_optimization_plan(plan_id)
    if not plan_record:
        raise HTTPException(status_code=404, detail=f"Optimization plan '{plan_id}' not found.")
        
    try:
        plan_details = json.loads(plan_record["plan_json"])
        plan_details["id"] = plan_record["id"]
        plan_details["created_at"] = plan_record["created_at"]
        return plan_details
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to load plan details: {e}")

@router.post("/optimize/plans/{plan_id}/export")
def export_optimization_plan(
    plan_id: str,
    format: str = Query(default="json"),
    repo: StorageBackend = Depends(get_repository)
):
    """
    Exports the optimization plan as a downloadable JSON file attachment.
    """
    if format.lower() != "json":
        raise HTTPException(status_code=400, detail=f"Unsupported format: '{format}'. Only 'json' is supported.")
        
    plan_record = repo.get_optimization_plan(plan_id)
    if not plan_record:
        raise HTTPException(status_code=404, detail=f"Optimization plan '{plan_id}' not found.")
        
    try:
        plan_details = json.loads(plan_record["plan_json"])
        plan_details["id"] = plan_record["id"]
        plan_details["created_at"] = plan_record["created_at"]
        
        # Build attachment response headers
        headers = {
            "Content-Disposition": f'attachment; filename="optimization-plan-{plan_id}.json"'
        }
        return Response(
            content=json.dumps(plan_details, indent=2),
            media_type="application/json",
            headers=headers
        )
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Failed to export plan: {e}")
