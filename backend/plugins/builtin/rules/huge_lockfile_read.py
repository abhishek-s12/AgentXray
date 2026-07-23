from typing import Any, Dict, List
from plugins.interfaces.analysis_rule import WasteDetectorRule
from services.waste_detector import _make_finding, _is_lockfile
from config import settings

class HugeLockfileReadRule(WasteDetectorRule):
    rule_id = "huge_lockfile_read"
    default_severity = "high"

    def evaluate(self, events: List[Dict[str, Any]], file_relevance: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        findings = []
        for e in events:
            if e.get("type") == "FileRead":
                meta = e.get("metadata", {}) or {}
                path = meta.get("file_path") or meta.get("path") or ""
                tokens = int(meta.get("tokens") or e.get("tokens_in") or 0)

                if _is_lockfile(path) and tokens > settings.unused_large_file_tokens_threshold:
                    findings.append(_make_finding(
                        rule_id=self.rule_id,
                        severity=self.default_severity,
                        title=f"Lockfile '{path}' read ({tokens} tokens)",
                        description=(
                            f"The lockfile '{path}' was read into context ({tokens} tokens). "
                            "Lockfiles are machine-generated dependency manifests that almost never "
                            "contain actionable information for an AI agent."
                        ),
                        related_event_ids=[e["id"]],
                        estimated_wasted_tokens=tokens,
                        suggestion=(
                            f"Add '{path}' to the agent's .agentignore or exclusion list. "
                            "If dependency versions are needed, query package.json (or equivalent) instead."
                        ),
                    ))
        return findings
