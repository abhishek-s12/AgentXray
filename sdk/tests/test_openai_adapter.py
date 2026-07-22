import pytest
from unittest.mock import MagicMock
from agentxray.adapters.openai_responses import track_openai_response

class MockCompletionDetails:
    def __init__(self, reasoning_tokens):
        self.reasoning_tokens = reasoning_tokens

class MockUsage:
    def __init__(self, prompt_tokens, completion_tokens, reasoning_tokens=None):
        self.prompt_tokens = prompt_tokens
        self.completion_tokens = completion_tokens
        if reasoning_tokens is not None:
            self.completion_tokens_details = MockCompletionDetails(reasoning_tokens)
        else:
            self.completion_tokens_details = None

class MockChatCompletion:
    def __init__(self, model, prompt_tokens, completion_tokens, reasoning_tokens=None):
        self.model = model
        self.usage = MockUsage(prompt_tokens, completion_tokens, reasoning_tokens)

def test_track_openai_response_object():
    mock_client = MagicMock()
    mock_response = MockChatCompletion("gpt-5", 100, 50, 10)

    event = track_openai_response(
        session_id="session-test-openai",
        openai_response=mock_response,
        client=mock_client
    )

    assert event["session_id"] == "session-test-openai"
    assert event["provider"] == "openai"
    assert event["model"] == "gpt-5"
    assert event["tokens_in"] == 100
    assert event["tokens_out"] == 50
    assert event["reasoning_tokens"] == 10
    assert event["type"] == "ResponseFinished"

    mock_client.ingest_events.assert_called_once_with([event])

def test_track_openai_response_dict():
    mock_client = MagicMock()
    mock_response = {
        "model": "gpt-5-mini",
        "usage": {
            "prompt_tokens": 150,
            "completion_tokens": 75,
            "completion_tokens_details": {
                "reasoning_tokens": 25
            }
        }
    }

    event = track_openai_response(
        session_id="session-test-openai-2",
        openai_response=mock_response,
        client=mock_client
    )

    assert event["session_id"] == "session-test-openai-2"
    assert event["provider"] == "openai"
    assert event["model"] == "gpt-5-mini"
    assert event["tokens_in"] == 150
    assert event["tokens_out"] == 75
    assert event["reasoning_tokens"] == 25
    assert event["type"] == "ResponseFinished"

    mock_client.ingest_events.assert_called_once_with([event])
