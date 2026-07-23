from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding
from config import settings

class LargeTerminalOutputRule(WasteDetectorRule):
    rule_id = "large_terminal_output"
    default_severity = "medium"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        findings = []
        for e in events:
            if e.get("type") == "ToolFinished":
                meta = e.get("metadata", {}) or {}
                output_tokens = int(meta.get("output_tokens") or e.get("tokens_out") or 0)
                tool_name = meta.get("tool_name") or meta.get("name") or "unknown tool"

                if output_tokens > settings.large_output_tokens_threshold:
                    findings.append(_make_finding(
                        rule_id=self.rule_id,
                        severity=self.default_severity,
                        title=f"Tool '{tool_name}' produced {output_tokens} output tokens",
                        description=(
                            f"The tool '{tool_name}' produced {output_tokens} tokens of output — "
                            f"above the {settings.large_output_tokens_threshold}-token threshold. "
                            "Large terminal outputs (e.g. test suites, build logs, ls -R) flood the context window."
                        ),
                        related_event_ids=[e["id"]],
                        estimated_wasted_tokens=max(0, output_tokens - settings.large_output_tokens_threshold),
                        suggestion=(
                            f"Truncate or summarise the output of '{tool_name}'. "
                            "For test runs, capture only failing tests. For shell commands, "
                            "pipe output through `head`, `tail`, or `grep` to extract relevant lines."
                        ),
                    ))
        return findings
