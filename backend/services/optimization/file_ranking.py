from typing import List, Dict, Any
from config import settings

def rank_files(file_relevance_rows: List[Dict[str, Any]], dependency_graph: Dict[str, Any]) -> List[Dict[str, Any]]:
    """
    Ranks files based on their base relevance score, adjusting the score if they are depended upon
    by highly relevant files using the DEPENDENCY_BOOST_FACTOR config parameter.
    
    Returns: List of Dicts with:
      - file_path
      - base_relevance_score
      - effective_rank_score
      - boosted_by_dependency
      - tokens_cost
    """
    edges = dependency_graph.get("edges", [])
    
    # Map for easy lookup of relevance by file path
    relevance_by_file = {r["file_path"]: r["relevance_score"] for r in file_relevance_rows}
    tokens_by_file = {r["file_path"]: r["tokens_cost"] for r in file_relevance_rows}
    
    ranked_files = []
    
    for row in file_relevance_rows:
        file_path = row["file_path"]
        base_relevance = row["relevance_score"]
        tokens_cost = row["tokens_cost"]
        
        # Find maximum relevance of any file that depends on (imports) this file
        max_dependent_relevance = 0.0
        for edge in edges:
            # edge format is {"from": A, "to": B}. We are file B. We check file A's relevance.
            if edge["to"] == file_path:
                from_file = edge["from"]
                if from_file in relevance_by_file:
                    max_dependent_relevance = max(max_dependent_relevance, relevance_by_file[from_file])
        
        # The dependency boost factor accounts for the fact that a utility file
        # or modular component that has a low direct relevance score might actually
        # be critical for the system because other highly relevant files import and
        # depend on it. By boosting its effective rank by a percentage of the parent's
        # relevance, we ensure it is not prematurely pruned from the token budget.
        effective_rank = base_relevance
        boosted = False
        
        if max_dependent_relevance > base_relevance:
            boost_amount = max_dependent_relevance * settings.dependency_boost_factor
            effective_rank = min(1.0, base_relevance + boost_amount)
            boosted = True
            
        ranked_files.append({
            "file_path": file_path,
            "base_relevance_score": base_relevance,
            "effective_rank_score": round(effective_rank, 4),
            "boosted_by_dependency": boosted,
            "tokens_cost": tokens_cost
        })
        
    return ranked_files
