import pytest
from services.optimization.context_planning import plan_context
from config import settings

def test_plan_context():
    ranked_files = [
        # Exclude candidate: low relevance, no boost
        {
            "file_path": "src/low_no_boost.py",
            "base_relevance_score": 0.1,
            "effective_rank_score": 0.1,
            "boosted_by_dependency": False,
            "tokens_cost": 100
        },
        # Not excluded because it was boosted
        {
            "file_path": "src/low_with_boost.py",
            "base_relevance_score": 0.1,
            "effective_rank_score": 0.34,
            "boosted_by_dependency": True,
            "tokens_cost": 100
        },
        # Compress candidate: large file, mid relevance
        {
            "file_path": "src/large_mid.py",
            "base_relevance_score": 0.3,
            "effective_rank_score": 0.3,
            "boosted_by_dependency": False,
            "tokens_cost": 2500
        },
        # Include candidate: small file, mid relevance (relevance >= 0.2 and < 0.5 but small)
        {
            "file_path": "src/small_mid.py",
            "base_relevance_score": 0.3,
            "effective_rank_score": 0.3,
            "boosted_by_dependency": False,
            "tokens_cost": 500
        },
        # Include candidate: high relevance
        {
            "file_path": "src/high.py",
            "base_relevance_score": 0.8,
            "effective_rank_score": 0.8,
            "boosted_by_dependency": False,
            "tokens_cost": 1500
        }
    ]
    graph = {"edges": [], "warnings": []}

    res = plan_context(ranked_files, graph)

    assert len(res) == 5
    
    statuses = {r["file_path"]: r["preliminary_status"] for r in res}
    
    assert statuses["src/low_no_boost.py"] == "exclude"
    assert statuses["src/low_with_boost.py"] == "include"
    assert statuses["src/large_mid.py"] == "compress"
    assert statuses["src/small_mid.py"] == "include"
    assert statuses["src/high.py"] == "include"
