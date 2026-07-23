from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding

class RepeatedGrepOrSearchRule(WasteDetectorRule):
    rule_id = "repeated_grep_or_search"
    default_severity = "low"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        SEARCH_TOOLS = {"grep", "search", "find_in_files", "search_files", "ripgrep", "rg", "search_web"}
        from collections import defaultdict
        query_map: Dict[str, List[str]] = defaultdict(list)

        for e in events:
            if e.get("type") == "ToolStarted":
                meta = e.get("metadata", {}) or {}
                tool_name = (meta.get("tool_name") or meta.get("name") or "").lower()
                if any(t in tool_name for t in SEARCH_TOOLS):
                    args = meta.get("args") or meta.get("input") or {}
                    query = ""
                    if isinstance(args, dict):
                        query = args.get("query") or args.get("pattern") or args.get("q") or ""
                    elif isinstance(args, str):
                        query = args
                    normalized = query.strip().lower()
                    if normalized:
                        query_map[normalized].append(e["id"])

        findings = []
        for query, event_ids in query_map.items():
            if len(event_ids) >= 2:
                findings.append(_make_finding(
                    rule_id=self.rule_id,
                    severity=self.default_severity,
                    title=f"Search for '{query[:60]}' repeated {len(event_ids)} times",
                    description=(
                        f"The search query '{query[:120]}' was executed {len(event_ids)} times. "
                        "Repeated searches with the same query return the same results and waste tokens."
                    ),
                    related_event_ids=event_ids,
                    estimated_wasted_tokens=(len(event_ids) - 1) * 200,
                    suggestion=(
                        "Cache search results within a session. If the codebase may change between searches, "
                        "consider re-searching only when a relevant write/edit event has occurred since the last search."
                    ),
                ))
        return findings
