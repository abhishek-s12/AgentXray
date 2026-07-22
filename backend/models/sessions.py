from pydantic import BaseModel
from typing import Optional, List

class SessionSummary(BaseModel):
    session_id: str
    started_at: int
    ended_at: Optional[int] = None
    is_live: bool = False
    total_tokens_in: int
    total_tokens_out: int
    file_count: int
    wasted_context_pct: float
    estimated_cost_usd: float
    provider: str


class FileRelevanceOut(BaseModel):
    file_path: str
    tokens_cost: int
    symbol_overlap_score: float
    embedding_similarity_score: float
    relevance_score: float
    is_wasted: bool


class WastedFileSummary(BaseModel):
    file_path: str
    tokens_cost: int
    relevance_score: float


class ProviderCostBreakdown(BaseModel):
    provider: str
    model: Optional[str] = None
    tokens_in: int
    tokens_out: int
    reasoning_tokens: int
    cost_usd: float


class SessionDetail(BaseModel):
    session_id: str
    total_tokens: int
    total_tokens_wasted: int
    wasted_context_pct: float
    top_wasted_files: List[WastedFileSummary]
    estimated_cost_usd: float
    cost_by_provider: List[ProviderCostBreakdown]

