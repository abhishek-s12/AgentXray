from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding

class RepeatedFileReadsRule(WasteDetectorRule):
    rule_id = "repeated_file_reads"
    default_severity = "medium"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        from collections import defaultdict
        file_reads: Dict[str, List[str]] = defaultdict(list)

        for e in events:
            if e.get("type") == "FileRead":
                meta = e.get("metadata", {}) or {}
                path = meta.get("file_path") or meta.get("path") or ""
                if path:
                    file_reads[path].append(e["id"])

        findings = []
        for path, event_ids in file_reads.items():
            if len(event_ids) >= 3:
                findings.append(_make_finding(
                    rule_id=self.rule_id,
                    severity=self.default_severity,
                    title=f"'{path}' read {len(event_ids)} times in this session",
                    description=(
                        f"The file '{path}' was read {len(event_ids)} times during this session. "
                        "Redundant file reads add tokens to the context window each time without providing new information."
                    ),
                    related_event_ids=event_ids,
                    estimated_wasted_tokens=sum(
                        int((events[next(i for i, ev in enumerate(events) if ev["id"] == eid)].get("tokens_in") or 0))
                        for eid in event_ids[1:]
                    ),
                    suggestion=(
                        f"Cache the contents of '{path}' in memory after the first read within a session "
                        "and reuse the cached version for subsequent accesses."
                    ),
                ))
        return findings
