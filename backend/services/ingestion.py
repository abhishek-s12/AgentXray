import time
from typing import List, Dict, Any, Optional, Literal, Union
from pydantic import BaseModel, Field, field_validator, model_validator
from db import SessionRepository

# --- Ingestion Request Schemas ---

class IngestEvent(BaseModel):
    id: str = Field(min_length=1)
    session_id: str = Field(min_length=1)
    parent_id: Optional[str] = None
    type: Literal["PromptStarted", "PromptFinished", "ToolStarted", "ToolFinished", "FileRead", "ResponseFinished"]
    timestamp: int
    duration_ms: Optional[int] = None
    tokens_in: Optional[int] = None
    tokens_out: Optional[int] = None
    metadata: Dict[str, Any] = Field(default_factory=dict)
    provider: Literal["anthropic", "openai", "gemini", "ollama", "custom"] = "anthropic"
    model: Optional[str] = None
    reasoning_tokens: Optional[int] = None

    @model_validator(mode="before")
    @classmethod
    def validate_provider(cls, data: Any) -> Any:
        if isinstance(data, dict):
            provider = data.get("provider")
            if provider is None:
                data["provider"] = "anthropic"
            elif provider not in ("anthropic", "openai", "gemini", "ollama", "custom"):
                meta = data.setdefault("metadata", {})
                meta["original_provider"] = provider
                data["provider"] = "custom"
        return data

    @field_validator("timestamp")
    @classmethod
    def validate_timestamp(cls, v: int) -> int:
        # reasonable unix ms epoch must be in milliseconds (13 digits)
        # 1,000,000,000,000 is Sep 2001; 3,000,000,000,000 is Jan 2065
        if v < 1_000_000_000_000 or v > 3_000_000_000_000:
            raise ValueError("Timestamp must be a valid Unix epoch in milliseconds (13 digits)")
        return v



class IngestFileRelevance(BaseModel):
    id: str = Field(min_length=1)
    session_id: str = Field(min_length=1)
    event_id: str = Field(min_length=1)
    file_path: str = Field(min_length=1)
    tokens_cost: int = Field(ge=0)
    symbol_overlap_score: float = Field(ge=0.0, le=1.0)
    embedding_similarity_score: float = Field(ge=0.0, le=1.0)
    relevance_score: float = Field(ge=0.0, le=1.0)
    is_wasted: bool


class IngestSessionEnd(BaseModel):
    session_id: str = Field(min_length=1)
    ended_at: int

    @field_validator("ended_at")
    @classmethod
    def validate_ended_at(cls, v: int) -> int:
        if v < 1_000_000_000_000 or v > 3_000_000_000_000:
            raise ValueError("ended_at must be a valid Unix epoch in milliseconds (13 digits)")
        return v


# --- Helper class to handle flexible payloads (single / batch) ---

def parse_events_payload(payload: Any) -> List[IngestEvent]:
    """
    Parses flexible payload shapes:
    - {"events": [ {event1}, {event2} ]}
    - [ {event1}, {event2} ]
    - {event1}
    """
    if isinstance(payload, dict):
        if "events" in payload:
            raw_list = payload["events"]
        else:
            raw_list = [payload]
    elif isinstance(payload, list):
        raw_list = payload
    else:
        raise ValueError("Invalid payload shape for events ingestion")

    return [IngestEvent(**item) for item in raw_list]


def parse_file_relevance_payload(payload: Any) -> List[IngestFileRelevance]:
    """
    Parses flexible payload shapes:
    - {"rows": [ {row1}, {row2} ]}
    - [ {row1}, {row2} ]
    - {row1}
    """
    if isinstance(payload, dict):
        if "rows" in payload:
            raw_list = payload["rows"]
        else:
            raw_list = [payload]
    elif isinstance(payload, list):
        raw_list = payload
    else:
        raise ValueError("Invalid payload shape for file relevance ingestion")

    return [IngestFileRelevance(**item) for item in raw_list]
