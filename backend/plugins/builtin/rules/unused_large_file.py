from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding
from config import settings

class UnusedLargeFileRule(WasteDetectorRule):
    rule_id = "unused_large_file"
    default_severity = "high"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        findings = []
        for fr in file_relevance:
            tokens_cost = int(fr.get("tokens_cost") or 0)
            relevance = float(fr.get("relevance_score") or 0.0)

            if (
                tokens_cost > settings.unused_large_file_tokens_threshold
                and relevance < settings.wasted_relevance_threshold
            ):
                path = fr.get("file_path", "")
                related_ids = [
                    e["id"] for e in events
                    if e.get("type") == "FileRead"
                    and (e.get("metadata", {}) or {}).get("file_path", "") == path
                ]
                findings.append(_make_finding(
                    rule_id=self.rule_id,
                    severity=self.default_severity,
                    title=f"Large file '{path}' read but barely used ({tokens_cost} tokens, relevance {relevance:.2f})",
                    description=(
                        f"'{path}' consumed {tokens_cost} tokens but had a relevance score of only {relevance:.2f} "
                        f"(threshold: {settings.wasted_relevance_threshold}). The file was read but its content "
                        "contributed minimally to the agent's task."
                    ),
                    related_event_ids=related_ids,
                    estimated_wasted_tokens=tokens_cost,
                    suggestion=(
                        f"Before reading '{path}', check whether only a specific function or symbol is needed. "
                        "Use targeted symbol lookup or grep instead of loading the entire file."
                    ),
                ))
        return findings
