from typing import List, Dict, Any
from config import settings

def plan_context(ranked_files: List[Dict[str, Any]], dependency_graph: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Categorizes ranked files into a preliminary include/exclude/compress status before applying the budget.
    - Exclude: effective_rank_score < wasted_relevance_threshold (0.2) AND not boosted_by_dependency.
    - Compress: tokens_cost >= unused_large_file_tokens_threshold (2000) AND wasted_relevance_threshold <= effective_rank_score < 0.5.
    - Include: everything else.
    
    Returns a copy/updated list of files, each with:
      - file_path
      - base_relevance_score
      - effective_rank_score
      - boosted_by_dependency
      - tokens_cost
      - preliminary_status
    """
    wasted_threshold = settings.wasted_relevance_threshold
    large_file_threshold = settings.unused_large_file_tokens_threshold
    
    planned_files = []
    
    for file in ranked_files:
        rank_score = file["effective_rank_score"]
        boosted = file["boosted_by_dependency"]
        cost = file["tokens_cost"]
        
        status = "include"
        if rank_score < wasted_threshold and not boosted:
            status = "exclude"
        elif cost >= large_file_threshold and wasted_threshold <= rank_score < 0.5:
            status = "compress"
            
        planned_files.append({
            **file,
            "preliminary_status": status
        })
        
    return planned_files
