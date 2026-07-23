from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding, _hash_args

class RepeatedToolCallsRule(WasteDetectorRule):
    rule_id = "repeated_tool_calls"
    default_severity = "medium"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        from collections import defaultdict
        call_map: Dict[str, List[str]] = defaultdict(list)

        for e in events:
            if e.get("type") == "ToolStarted":
                meta = e.get("metadata", {}) or {}
                tool_name = meta.get("tool_name") or meta.get("name") or ""
                args = meta.get("args") or meta.get("input") or {}
                if tool_name:
                    key = f"{tool_name}::{_hash_args(args)}"
                    call_map[key].append(e["id"])

        findings = []
        for key, event_ids in call_map.items():
            if len(event_ids) >= 3:
                tool_name = key.split("::")[0]
                findings.append(_make_finding(
                    rule_id=self.rule_id,
                    severity=self.default_severity,
                    title=f"Tool '{tool_name}' called {len(event_ids)} times with identical arguments",
                    description=(
                        f"The tool '{tool_name}' was called {len(event_ids)} times with the exact same arguments. "
                        "Since the inputs are identical, all calls after the first return the same result."
                    ),
                    related_event_ids=event_ids,
                    estimated_wasted_tokens=len(event_ids) * 50,
                    suggestion=(
                        f"Memoize the result of '{tool_name}' calls within a session. "
                        "If the tool result could have changed, add an explicit cache-invalidation strategy."
                    ),
                ))
        return findings
