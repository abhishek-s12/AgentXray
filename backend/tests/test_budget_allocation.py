import pytest
from services.optimization.budget_allocation import allocate_budget

def test_allocate_budget_fits_all():
    planned_files = [
        {"file_path": "src/a.py", "preliminary_status": "include", "effective_rank_score": 0.8, "tokens_cost": 500},
        {"file_path": "src/b.py", "preliminary_status": "compress", "effective_rank_score": 0.4, "tokens_cost": 1000},
        {"file_path": "src/c.py", "preliminary_status": "exclude", "effective_rank_score": 0.1, "tokens_cost": 200},
    ]
    # budget = 2000
    # included: a.py cost 500
    # compressed: b.py compressed cost 600
    # total cost = 1100 <= 2000
    res = allocate_budget(planned_files, 2000)
    
    assert len(res["included"]) == 1
    assert res["included"][0]["file_path"] == "src/a.py"
    
    assert len(res["compressed"]) == 1
    assert res["compressed"][0]["file_path"] == "src/b.py"
    assert res["compressed"][0]["estimated_compressed_tokens"] == 600
    
    assert len(res["excluded"]) == 1
    assert res["excluded"][0]["file_path"] == "src/c.py"
    assert res["excluded"][0]["reason"] == "Excluded due to low relevance score"

def test_allocate_budget_overflow():
    planned_files = [
        {"file_path": "src/high1.py", "preliminary_status": "include", "effective_rank_score": 0.9, "tokens_cost": 800},
        {"file_path": "src/high2.py", "preliminary_status": "include", "effective_rank_score": 0.8, "tokens_cost": 600},
        {"file_path": "src/comp.py", "preliminary_status": "compress", "effective_rank_score": 0.4, "tokens_cost": 1000},
        {"file_path": "src/low.py", "preliminary_status": "exclude", "effective_rank_score": 0.1, "tokens_cost": 200},
    ]
    # budget = 1000
    # high1.py fits (800). remaining budget = 200.
    # high2.py (600) does not fit -> excluded due to budget.
    # comp.py (compressed cost 600) does not fit -> excluded due to budget.
    # low.py is excluded due to relevance.
    res = allocate_budget(planned_files, 1000)
    
    assert len(res["included"]) == 1
    assert res["included"][0]["file_path"] == "src/high1.py"
    
    assert len(res["compressed"]) == 0
    
    assert len(res["excluded"]) == 3
    
    # Check reasons
    reasons = {e["file_path"]: e["reason"] for e in res["excluded"]}
    assert reasons["src/high2.py"] == "Excluded due to token budget constraint"
    assert reasons["src/comp.py"] == "Excluded due to token budget constraint"
    assert reasons["src/low.py"] == "Excluded due to low relevance score"
