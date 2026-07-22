from typing import List, Dict, Any

def calculate_wasted_context_pct(files: List[Dict[str, Any]]) -> float:
    """
    Calculates the percentage of tokens_cost that is wasted.
    wasted_context_pct = (sum(tokens_cost where is_wasted is True) / sum(tokens_cost for all files)) * 100
    """
    total_cost = 0
    wasted_cost = 0
    
    for file in files:
        cost = file.get("tokens_cost", 0)
        total_cost += cost
        if file.get("is_wasted", False):
            wasted_cost += cost
            
    if total_cost == 0:
        return 0.0
        
    return round((wasted_cost / total_cost) * 100.0, 2)


def is_wasted_file(relevance_score: float, threshold: float) -> bool:
    """
    Determines if a file is wasted based on the relevance score and threshold.
    """
    return relevance_score < threshold
