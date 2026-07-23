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

    # Try to load and use the OpenAIProvider plugin for normalization
    provider_plugin = None
    try:
        from plugins.builtin.openai_provider import OpenAIProvider
        provider_plugin = OpenAIProvider()
    except ImportError:
        pass

    if provider_plugin is not None:
        # Convert response to dict for the plugin
        if isinstance(openai_response, dict):
            raw_dict = openai_response
        else:
            if hasattr(openai_response, "model_dump"):
                raw_dict = openai_response.model_dump()
            elif hasattr(openai_response, "dict"):
                raw_dict = openai_response.dict()
            else:
                raw_dict = {
                    "model": getattr(openai_response, "model", "unknown"),
                    "usage": {}
                }
                usage = getattr(openai_response, "usage", None)
                if usage:
                    raw_dict["usage"]["prompt_tokens"] = getattr(usage, "prompt_tokens", 0)
                    raw_dict["usage"]["completion_tokens"] = getattr(usage, "completion_tokens", 0)
                    details = getattr(usage, "completion_tokens_details", None)
                    if details:
                        raw_dict["usage"]["completion_tokens_details"] = {
                            "reasoning_tokens": getattr(details, "reasoning_tokens", None)
                        }

        normalized = provider_plugin.normalize_event(raw_dict)
        model = normalized.model
        tokens_in = normalized.tokens_in
        tokens_out = normalized.tokens_out
        reasoning_tokens = normalized.reasoning_tokens
    else:
        # Fallback to hardcoded SDK parsing if plugin is not installed
        if hasattr(openai_response, "model"):
            model = openai_response.model
        elif isinstance(openai_response, dict):
            model = openai_response.get("model")
        else:
            model = "unknown"

        tokens_in = 0
        tokens_out = 0
        reasoning_tokens = None

        if hasattr(openai_response, "usage") and openai_response.usage:
            usage = openai_response.usage
            if hasattr(usage, "prompt_tokens"):
                tokens_in = usage.prompt_tokens
            if hasattr(usage, "completion_tokens"):
                tokens_out = usage.completion_tokens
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

