# AgentXray Plugin Development Guide

This guide explains how to develop and distribute plugins for the AgentXray local-first observability tool.

## Architectural Design Choice: Why `entry_points`?

Instead of a custom plugin-folder-scanning approach (which requires security isolation, custom paths, and proprietary configuration schemas), AgentXray uses Python's standard `entry_points` mechanism (`importlib.metadata`). 

This choice has several advantages:
1. **Ecosystem Conventions**: It leverages the standard Python packaging ecosystem (the same mechanism used by `pytest`, `Sphinx`, and `setuptools`).
2. **Standard Tooling**: Plugin authors can develop, test, and package their plugins as regular Python packages, distribute them via PyPI (or local wheels), and install them using standard tools like `pip` or `poetry`.
3. **No Dynamic Loading Complexity**: Avoiding directory scanning prevents security risks associated with arbitrary in-process code execution from unsanitized folders.

---

## Version Compatibility Contract

To ensure API stability, every plugin must declare a `PLUGIN_API_VERSION` constant.
- The constant can be exported as a module-level variable (e.g. `PLUGIN_API_VERSION = "1.0"`) or as a class attribute on the plugin class itself.
- During startup, `PluginRegistry` validates that the plugin's `PLUGIN_API_VERSION` matches its supported range (currently only `"1.0"` is supported).
- Any plugin with an incompatible or missing version is rejected at load time with a clear, informative error.

---

## How to Register Plugins in `pyproject.toml`

To declare plugins in your own package, add them under the corresponding entry point group under `[project.entry-points]`:

```toml
[project.entry-points."agentxray.providers"]
my_provider = "my_plugin.provider:MyProvider"

[project.entry-points."agentxray.analysis_rules"]
my_rule = "my_plugin.rules:MyRule"

[project.entry-points."agentxray.storage_backends"]
my_db = "my_plugin.db:MyDatabaseBackend"

[project.entry-points."agentxray.exporters"]
my_format = "my_plugin.exporter:MyExporter"

[project.entry-points."agentxray.visualizations"]
my_viz = "my_plugin.viz:MyVisualization"
```

---

## Minimal Working Examples per Category

### 1. Provider Plugin (`agentxray.providers`)

Allows normalization of raw LLM response logs and custom cost calculations.

```python
from typing import Any, List, Optional
from plugins.interfaces.provider import ProviderPlugin, NormalizedEvent

class CustomProvider(ProviderPlugin):
    PLUGIN_API_VERSION = "1.0"
    name = "custom_provider"
    supported_models = ["model-v1"]

    def normalize_event(self, raw_response: dict) -> NormalizedEvent:
        return NormalizedEvent(
            provider=self.name,
            model=raw_response.get("model", "model-v1"),
            tokens_in=raw_response.get("prompt_tokens", 0),
            tokens_out=raw_response.get("completion_tokens", 0),
            reasoning_tokens=raw_response.get("reasoning_tokens")
        )

    def estimate_cost(
        self,
        model: str,
        tokens_in: int,
        tokens_out: int,
        reasoning_tokens: Optional[int],
        db_conn: Any = None,
        timestamp: int = 0
    ) -> float:
        # Tiered pricing or flat rate override
        return (tokens_in + tokens_out) * 0.000002
```

### 2. Analysis Rule Plugin (`agentxray.analysis_rules`)

Allows third parties to write custom deterministic checks to detect wasted context window usage.

```python
from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding

class RedundantToolCallsRule(WasteDetectorRule):
    PLUGIN_API_VERSION = "1.0"
    rule_id = "redundant_tool_calls"
    default_severity = "low"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        findings = []
        # Your logic here to scan event list and generate findings
        return findings
```

### 3. Storage Backend Plugin (`agentxray.storage_backends`)

Allows extending AgentXray's database compatibility (e.g. SQLite, PostgreSQL) to other backends like DuckDB or ClickHouse.

```python
from db.base import StorageBackend

class DuckDBBackend(StorageBackend):
    PLUGIN_API_VERSION = "1.0"

    def __init__(self, connection_uri: str):
        self.uri = connection_uri

    def check_health(self) -> bool:
        return True
    
    # Implement all other abstract methods of StorageBackend from db/base.py...
```

### 4. Exporter Plugin (`agentxray.exporters`)

Allows exporting session timelines and summaries in other file formats (e.g., CSV, JSON, Markdown).

```python
from typing import AsyncIterator
from plugins.interfaces.exporter import Exporter, FullSessionExport

class MarkdownExporter(Exporter):
    PLUGIN_API_VERSION = "1.0"
    format_name = "md"
    content_type = "text/markdown"

    async def export(self, session_data: FullSessionExport) -> AsyncIterator[bytes]:
        yield f"# Session Export: {session_data.session_id}\n\n".encode("utf-8")
        yield f"Total Tokens: {session_data.summary.get('total_tokens')}\n".encode("utf-8")
```

### 5. Visualization Plugin (`agentxray.visualizations`)

Exposes metadata computation logic for custom widgets or charts.

```python
from typing import Any
from plugins.interfaces.visualization import VisualizationPlugin

class TokenSplitViz(VisualizationPlugin):
    PLUGIN_API_VERSION = "1.0"
    name = "token_split"
    applies_to = "context"

    def compute_data(self, session_id: str, repo: Any = None) -> dict:
        summary = repo.get_session_summary(session_id)
        return {
            "tokens_in": summary.get("tokens_in", 0),
            "tokens_out": summary.get("tokens_out", 0)
        }
```
