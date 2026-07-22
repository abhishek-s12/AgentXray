from typing import List, Dict, Any
from config import settings

def allocate_budget(planned_files: List[Dict[str, Any]], token_budget: int) -> Dict[str, Any]:
    """
    Allocates files into included, compressed, and excluded categories based on the token budget.
    
    Greedy allocation strategy:
    1. Include "include" files by effective_rank_score descending while they fit within the budget.
    2. Include "compress" files (at their estimated compressed size) by effective_rank_score descending
       while they fit within the remaining budget.
    3. Any file that does not fit or was pre-excluded gets placed in "excluded" with a specific reason.
    
    Returns:
      {
        "included": List[Dict],
        "compressed": List[Dict],
        "excluded": List[Dict]
      }
    """
    remaining_budget = token_budget
    
    included = []
    compressed = []
    excluded = []
    
    # Separate candidates
    include_candidates = [f for f in planned_files if f["preliminary_status"] == "include"]
    compress_candidates = [f for f in planned_files if f["preliminary_status"] == "compress"]
    exclude_candidates = [f for f in planned_files if f["preliminary_status"] == "exclude"]
    
    # Sort candidates by effective_rank_score descending
    include_candidates.sort(key=lambda x: x["effective_rank_score"], reverse=True)
    compress_candidates.sort(key=lambda x: x["effective_rank_score"], reverse=True)
    
    # 1. Allocate "include" files
    for file in include_candidates:
        cost = file["tokens_cost"]
        if cost <= remaining_budget:
            included.append({
                **file,
                "reason": "Included by rank and relevance"
            })
            remaining_budget -= cost
        else:
            excluded.append({
                **file,
                "reason": "Excluded due to token budget constraint"
            })
            
    # 2. Allocate "compress" files
    reduction = getattr(settings, "compression_reduction_factor", 0.4)
    for file in compress_candidates:
        cost = file["tokens_cost"]
        compressed_size = int(cost * (1.0 - reduction))
        
        if compressed_size <= remaining_budget:
            compressed.append({
                **file,
                "estimated_compressed_tokens": compressed_size,
                "reason": "Compressed to fit budget"
            })
            remaining_budget -= compressed_size
        else:
            excluded.append({
                **file,
                "reason": "Excluded due to token budget constraint"
            })
            
    # 3. Add relevance-based exclusions from Stage 4
    for file in exclude_candidates:
        excluded.append({
            **file,
            "reason": "Excluded due to low relevance score"
        })
        
    return {
        "included": included,
        "compressed": compressed,
        "excluded": excluded
    }
