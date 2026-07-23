# AgentXray Python SDK

Python instrumentation client for logging context observability, token costs, and LLM events to the AgentXray backend.

## Installation

Install directly from the source directory:
```bash
pip install .
```

---

## Usage

### 1. Simple Session Tracing
Wrap your agent actions inside the `trace_session` block:
```python
from agentxray.sdk import trace_session

with trace_session("resolve-auth-error") as session:
    # Perform actions
    session.record_file_read("src/auth/login.py", tokens=340)
    session.record_tool_call("grep_search", {"query": "login"}, response_tokens=50)
```

### 2. Automatic LLM Tracing
AgentXray provides client wrapper decorators that intercept calls to OpenAI and Anthropic clients:

#### OpenAI
```python
from agentxray.sdk import trace_session
from openai import OpenAI

with trace_session("resolve-auth-error") as session:
    # Wrap standard OpenAI client
    client = session.wrap_openai(OpenAI())
    
    # Calls to ChatCompletions are automatically captured, measured, and normalizd
    response = client.chat.completions.create(
        model="gpt-4o",
        messages=[{"role": "user", "content": "Explain git rebase"}]
    )
```

#### Anthropic
```python
from agentxray.sdk import trace_session
from anthropic import Anthropic

with trace_session("resolve-auth-error") as session:
    # Wrap standard Anthropic client
    client = session.wrap_anthropic(Anthropic())
    
    # Message creations are automatically captured and logged
    response = client.messages.create(
        model="claude-3-5-sonnet-20240620",
        max_tokens=1024,
        messages=[{"role": "user", "content": "Explain git rebase"}]
    )
```

---

## Features
- **Semantic Text Embeddings**: Computes TF-IDF symbol overlap and cosine similarity to evaluate prompt context file relevance.
- **Provider Normalization**: Maps diverse JSON response parameters (like input tokens, output tokens, cached tokens, and reasoning tokens) to a standard schema.
- **Automatic Cost Profiling**: Feeds calculations to the backend to maintain cumulative financial dashboards.
