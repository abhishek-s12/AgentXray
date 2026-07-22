import time
import uuid
from typing import Any, Dict, Optional
from agentxray.client import AgentXrayClient

def track_openai_response(
    session_id: str,
    openai_response: Any,
    client: Optional[AgentXrayClient] = None,
    parent_id: Optional[str] = None
) -> Dict[str, Any]:
    """
    Extracts usage details from an OpenAI response object and logs it to AgentXray.
    Works with either dict-like responses or pydantic/object-based responses from official openai SDK.
    """
    if client is None:
        client = AgentXrayClient()

    # Extract model
    if hasattr(openai_response, "model"):
        model = openai_response.model
    elif isinstance(openai_response, dict):
        model = openai_response.get("model")
    else:
        model = "unknown"

    # Extract usage
    tokens_in = 0
    tokens_out = 0
    reasoning_tokens = None

    if hasattr(openai_response, "usage") and openai_response.usage:
        usage = openai_response.usage
        if hasattr(usage, "prompt_tokens"):
            tokens_in = usage.prompt_tokens
        if hasattr(usage, "completion_tokens"):
            tokens_out = usage.completion_tokens
        
        # reasoning tokens
        details = getattr(usage, "completion_tokens_details", None)
        if details and hasattr(details, "reasoning_tokens"):
            reasoning_tokens = details.reasoning_tokens
    elif isinstance(openai_response, dict) and "usage" in openai_response:
        usage = openai_response["usage"]
        tokens_in = usage.get("prompt_tokens", 0)
        tokens_out = usage.get("completion_tokens", 0)
        details = usage.get("completion_tokens_details")
        if isinstance(details, dict):
            reasoning_tokens = details.get("reasoning_tokens")

    # Generate a unique event ID
    event_id = f"evt-oa-{uuid.uuid4()}"
    timestamp_ms = int(time.time() * 1000)

    # Construct the normalized event envelope
    event = {
        "id": event_id,
        "session_id": session_id,
        "parent_id": parent_id,
        "type": "ResponseFinished",
        "timestamp": timestamp_ms,
        "duration_ms": 0,
        "tokens_in": tokens_in,
        "tokens_out": tokens_out,
        "provider": "openai",
        "model": model,
        "reasoning_tokens": reasoning_tokens,
        "metadata": {
            "source": "openai_adapter"
        }
    }

    # Ingest event
    client.ingest_events([event])
    return event
