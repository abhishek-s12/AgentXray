from typing import Dict, Any

class PlanValidationError(Exception):
    """Raised when an optimization plan violates sanity-check constraints."""
    pass

def validate_optimization_plan(plan: Dict[str, Any], token_budget: int) -> None:
    """
    Sanity-checks the final plan object:
    - Total estimated tokens (included + compressed) <= token_budget.
    - Every excluded file must have a non-empty reason.
    - No file appears in more than one category.
    """
    included = plan.get("included", [])
    compressed = plan.get("compressed", [])
    excluded = plan.get("excluded", [])
    
    total_tokens = 0
    file_categories = {}  # file_path -> category
    
    # 1. Check Included files
    for file in included:
        path = file.get("file_path")
        if not path:
            raise PlanValidationError("File item missing 'file_path'.")
            
        if path in file_categories:
            raise PlanValidationError(f"File '{path}' appears in multiple categories: {file_categories[path]} and included.")
        file_categories[path] = "included"
        
        total_tokens += file.get("tokens_cost", 0)
        
    # 2. Check Compressed files
    for file in compressed:
        path = file.get("file_path")
        if not path:
            raise PlanValidationError("File item missing 'file_path'.")
            
        if path in file_categories:
            raise PlanValidationError(f"File '{path}' appears in multiple categories: {file_categories[path]} and compressed.")
        file_categories[path] = "compressed"
        
        # Uses estimated_compressed_tokens if present, fallback to tokens_cost
        total_tokens += file.get("estimated_compressed_tokens", file.get("tokens_cost", 0))
        
    # 3. Check Excluded files
    for file in excluded:
        path = file.get("file_path")
        if not path:
            raise PlanValidationError("File item missing 'file_path'.")
            
        if path in file_categories:
            raise PlanValidationError(f"File '{path}' appears in multiple categories: {file_categories[path]} and excluded.")
        file_categories[path] = "excluded"
        
        reason = file.get("reason", "").strip()
        if not reason:
            raise PlanValidationError(f"Excluded file '{path}' must have a non-empty explanation/reason.")
            
    # 4. Check budget limit
    if total_tokens > token_budget:
        raise PlanValidationError(
            f"Total planned tokens ({total_tokens}) exceed the requested budget limit ({token_budget})."
        )
