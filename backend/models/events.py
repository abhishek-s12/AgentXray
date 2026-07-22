from pydantic import BaseModel, Field
from typing import Optional, Dict, Any, Literal

class EventOut(BaseModel):
    id: str
    session_id: Optional[str] = None
    parent_id: Optional[str] = None
    type: Literal["PromptStarted", "PromptFinished", "ToolStarted", "ToolFinished", "FileRead", "ResponseFinished", "ContextAdded", "ContextRemoved"]
    timestamp: int
    duration_ms: Optional[int] = None
    tokens_in: Optional[int] = None
    tokens_out: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    provider: str
    model: Optional[str] = None
    reasoning_tokens: Optional[int] = None

