"""
Waste Detector Service - Phase 4

Deterministic rule engine that scans a session's events and file_relevance rows
to produce concrete, explained waste findings. Each rule is a pure function:
    (events, file_relevance_rows) → list[Finding]

Rules run independently and their outputs are combined. This makes the system
inspectable and debuggable — a user can see exactly which rule fired and why.

Rules do NOT use ML or heuristic scoring; they are deterministic threshold-based
checks, critical for user trust and reproducibility.

DESIGN NOTE (Phase 5+ extension point): A plugin-based custom rule system is the
natural next step once there's a concrete second consumer of this interface. For
Phase 4's 7 built-in rules, a flat single-file layout is correct — don't
over-engineer a plugin system yet.

TRADE-OFF NOTE: Waste finding computation is triggered on-read (cache-and-recompute-
on-stale), not by a background job scheduler. This is acceptable at Phase 4 scale
but will need revisiting if session counts grow large or rules become expensive.
"""
import hashlib
import json
import re
import uuid
from fnmatch import fnmatch
from typing import Any, Dict, List

from config import settings

# ---------------------------------------------------------------------------
# Finding model (plain dicts for simplicity / compatibility with db.py)
# ---------------------------------------------------------------------------

def _make_finding(
    rule_id: str,
    severity: str,
    title: str,
    description: str,
    related_event_ids: List[str],
    estimated_wasted_tokens: int,
    suggestion: str,
) -> Dict[str, Any]:
    return {
        "id": str(uuid.uuid4()),
        "rule_id": rule_id,
        "severity": severity,
        "title": title,
        "description": description,
        "related_event_ids": related_event_ids,
        "estimated_wasted_tokens": estimated_wasted_tokens,
        "suggestion": suggestion,
    }


# ---------------------------------------------------------------------------
# Helper utilities
# ---------------------------------------------------------------------------

def _is_lockfile(file_path: str) -> bool:
    """Returns True if the file path matches any configured lockfile pattern."""
    basename = file_path.split("/")[-1].split("\\")[-1]
    return basename in settings.lockfile_patterns


def _is_doc_file(file_path: str) -> bool:
    """Returns True if the file path matches any configured doc/readme pattern."""
    basename = file_path.split("/")[-1].split("\\")[-1]
    for pattern in settings.doc_patterns:
        if "**" in pattern:
            # Match anywhere in the path
            suffix = pattern.replace("**/", "")
            if fnmatch(basename, suffix) or fnmatch(file_path, pattern):
                return True
        elif fnmatch(basename, pattern):
            return True
    return False


def _hash_args(args: Any) -> str:
    """Stable hash of tool call arguments for deduplication."""
    try:
        canonical = json.dumps(args, sort_keys=True)
    except Exception:
        canonical = str(args)
    return hashlib.sha256(canonical.encode()).hexdigest()[:16]


# ---------------------------------------------------------------------------
# Rule 1: repeated_file_reads
# ---------------------------------------------------------------------------

def rule_repeated_file_reads(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.repeated_file_reads import RepeatedFileReadsRule
    return RepeatedFileReadsRule().evaluate(events, [])


def rule_repeated_tool_calls(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.repeated_tool_calls import RepeatedToolCallsRule
    return RepeatedToolCallsRule().evaluate(events, [])


def rule_repeated_grep_or_search(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.repeated_grep_or_search import RepeatedGrepOrSearchRule
    return RepeatedGrepOrSearchRule().evaluate(events, [])


def rule_unused_large_file(
    events: List[Dict[str, Any]],
    file_relevance_rows: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.unused_large_file import UnusedLargeFileRule
    return UnusedLargeFileRule().evaluate(events, file_relevance_rows)


def rule_huge_lockfile_read(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.huge_lockfile_read import HugeLockfileReadRule
    return HugeLockfileReadRule().evaluate(events, [])


def rule_repeated_readme_or_docs(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.repeated_readme_or_docs import RepeatedReadmeOrDocsRule
    return RepeatedReadmeOrDocsRule().evaluate(events, [])


def rule_large_terminal_output(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    from plugins.builtin.rules.large_terminal_output import LargeTerminalOutputRule
    return LargeTerminalOutputRule().evaluate(events, [])


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

def run_all_rules(
    session_id: str,
    events: List[Dict[str, Any]],
    file_relevance_rows: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Runs all registered waste-detector rules against the same event + file_relevance data.
    Returns findings sorted by severity (high first) then estimated_wasted_tokens descending.
    Deterministic and side-effect-free: same input always produces same findings.
    """
    from plugins.registry import plugin_registry
    import logging
    rule_logger = logging.getLogger("agentxray.rules")

    findings: List[Dict[str, Any]] = []

    # Wrap each plugin method call in try/except for error isolation
    for name, rule in plugin_registry.analysis_rules.items():
        try:
            res = rule.evaluate(events, file_relevance_rows)
            if res:
                findings.extend(res)
        except Exception as e:
            rule_logger.error(f"Error running rule plugin '{name}': {e}", exc_info=True)
            # A single misbehaving plugin must not crash the whole application, so skip it

    severity_weights = {"high": 3, "medium": 2, "low": 1}
    findings.sort(
        key=lambda f: (severity_weights.get(f.get("severity", "low"), 0), f.get("estimated_wasted_tokens", 0)),
        reverse=True,
    )
    return findings

