from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding, _is_doc_file

class RepeatedReadmeOrDocsRule(WasteDetectorRule):
    rule_id = "repeated_readme_or_docs"
    default_severity = "low"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        from collections import defaultdict
        doc_reads: Dict[str, List[str]] = defaultdict(list)

        for e in events:
            if e.get("type") == "FileRead":
                meta = e.get("metadata", {}) or {}
                path = meta.get("file_path") or meta.get("path") or ""
                if path and _is_doc_file(path):
                    doc_reads[path].append(e["id"])

        findings = []
        for path, event_ids in doc_reads.items():
            if len(event_ids) >= 2:
                findings.append(_make_finding(
                    rule_id=self.rule_id,
                    severity=self.default_severity,
                    title=f"Documentation file '{path}' read {len(event_ids)} times",
                    description=(
                        f"The documentation file '{path}' was read {len(event_ids)} times during this session. "
                        "Documentation files change rarely; re-reading them wastes tokens."
                    ),
                    related_event_ids=event_ids,
                    estimated_wasted_tokens=(len(event_ids) - 1) * 500,
                    suggestion=(
                        f"Cache the contents of '{path}' in the session context after the first read. "
                        "Re-read only if an explicit write/edit to the file has occurred."
                    ),
                ))
        return findings
