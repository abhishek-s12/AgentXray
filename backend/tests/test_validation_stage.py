import pytest
from services.optimization.validation import validate_optimization_plan, PlanValidationError

def test_validate_plan_valid():
    plan = {
        "included": [
            {"file_path": "src/a.py", "tokens_cost": 500}
        ],
        "compressed": [
            {"file_path": "src/b.py", "tokens_cost": 1000, "estimated_compressed_tokens": 600}
        ],
        "excluded": [
            {"file_path": "src/c.py", "tokens_cost": 200, "reason": "Excluded due to low relevance"}
        ]
    }
    # total tokens = 500 + 600 = 1100 <= 1200
    validate_optimization_plan(plan, 1200)  # Should not raise any error

def test_validate_plan_over_budget():
    plan = {
        "included": [
            {"file_path": "src/a.py", "tokens_cost": 800}
        ],
        "compressed": [
            {"file_path": "src/b.py", "tokens_cost": 1000, "estimated_compressed_tokens": 600}
        ],
        "excluded": []
    }
    # total = 800 + 600 = 1400 > 1000
    with pytest.raises(PlanValidationError, match="exceed the requested budget limit"):
        validate_optimization_plan(plan, 1000)

def test_validate_plan_duplicate_file():
    plan = {
        "included": [
            {"file_path": "src/a.py", "tokens_cost": 500}
        ],
        "compressed": [
            {"file_path": "src/a.py", "tokens_cost": 500, "estimated_compressed_tokens": 300}
        ],
        "excluded": []
    }
    with pytest.raises(PlanValidationError, match="appears in multiple categories"):
        validate_optimization_plan(plan, 1000)

def test_validate_plan_missing_exclude_reason():
    plan = {
        "included": [],
        "compressed": [],
        "excluded": [
            {"file_path": "src/c.py", "tokens_cost": 200, "reason": ""}
        ]
    }
    with pytest.raises(PlanValidationError, match="must have a non-empty explanation/reason"):
        validate_optimization_plan(plan, 1000)
