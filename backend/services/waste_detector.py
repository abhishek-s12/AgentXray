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
    """
    Fires when the same file_path appears in FileRead events 3 or more times
    within a single session. Reading the same file many times indicates a caching
    opportunity.
    """
    from collections import defaultdict
    file_reads: Dict[str, List[str]] = defaultdict(list)  # file_path → event_ids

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
                rule_id="repeated_file_reads",
                severity="medium",
                title=f"'{path}' read {len(event_ids)} times in this session",
                description=(
                    f"The file '{path}' was read {len(event_ids)} times during this session. "
                    "Redundant file reads add tokens to the context window each time without providing new information."
                ),
                related_event_ids=event_ids,
                estimated_wasted_tokens=sum(
                    int((events[next(i for i, ev in enumerate(events) if ev["id"] == eid)].get("tokens_in") or 0))
                    for eid in event_ids[1:]  # first read is necessary
                ),
                suggestion=(
                    f"Cache the contents of '{path}' in memory after the first read within a session "
                    "and reuse the cached version for subsequent accesses."
                ),
            ))
    return findings


# ---------------------------------------------------------------------------
# Rule 2: repeated_tool_calls
# ---------------------------------------------------------------------------

def rule_repeated_tool_calls(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Fires when the same tool is called with identical arguments 3 or more times.
    Identical tool+args results are deterministic — a cache hit saves all repeat tokens.
    """
    from collections import defaultdict
    call_map: Dict[str, List[str]] = defaultdict(list)  # (tool_name, args_hash) → event_ids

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
                rule_id="repeated_tool_calls",
                severity="medium",
                title=f"Tool '{tool_name}' called {len(event_ids)} times with identical arguments",
                description=(
                    f"The tool '{tool_name}' was called {len(event_ids)} times with the exact same arguments. "
                    "Since the inputs are identical, all calls after the first return the same result."
                ),
                related_event_ids=event_ids,
                estimated_wasted_tokens=len(event_ids) * 50,  # conservative estimate per call overhead
                suggestion=(
                    f"Memoize the result of '{tool_name}' calls within a session. "
                    "If the tool result could have changed, add an explicit cache-invalidation strategy."
                ),
            ))
    return findings


# ---------------------------------------------------------------------------
# Rule 3: repeated_grep_or_search
# ---------------------------------------------------------------------------

def rule_repeated_grep_or_search(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Fires when grep or search-type tools are called with overlapping / identical
    query strings 2 or more times. Even 2 repetitions indicate redundant searches.
    """
    SEARCH_TOOLS = {"grep", "search", "find_in_files", "search_files", "ripgrep", "rg", "search_web"}
    from collections import defaultdict
    query_map: Dict[str, List[str]] = defaultdict(list)  # normalized_query → event_ids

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
                rule_id="repeated_grep_or_search",
                severity="low",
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


# ---------------------------------------------------------------------------
# Rule 4: unused_large_file
# ---------------------------------------------------------------------------

def rule_unused_large_file(
    events: List[Dict[str, Any]],
    file_relevance_rows: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Fires when a file has tokens_cost above the configured threshold AND
    a relevance_score below the wasted threshold. High cost, low relevance = wasted context.
    """
    findings = []
    for fr in file_relevance_rows:
        tokens_cost = int(fr.get("tokens_cost") or 0)
        relevance = float(fr.get("relevance_score") or 0.0)

        if (
            tokens_cost > settings.unused_large_file_tokens_threshold
            and relevance < settings.wasted_relevance_threshold
        ):
            # Find associated FileRead events for this file
            path = fr.get("file_path", "")
            related_ids = [
                e["id"] for e in events
                if e.get("type") == "FileRead"
                and (e.get("metadata", {}) or {}).get("file_path", "") == path
            ]
            findings.append(_make_finding(
                rule_id="unused_large_file",
                severity="high",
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


# ---------------------------------------------------------------------------
# Rule 5: huge_lockfile_read
# ---------------------------------------------------------------------------

def rule_huge_lockfile_read(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Fires when a known lockfile (package-lock.json, yarn.lock, etc.) is read
    with a token cost above the configured large-file threshold. Lockfiles almost
    never contain actionable information for an agent.
    """
    findings = []
    for e in events:
        if e.get("type") == "FileRead":
            meta = e.get("metadata", {}) or {}
            path = meta.get("file_path") or meta.get("path") or ""
            tokens = int(meta.get("tokens") or e.get("tokens_in") or 0)

            if _is_lockfile(path) and tokens > settings.unused_large_file_tokens_threshold:
                findings.append(_make_finding(
                    rule_id="huge_lockfile_read",
                    severity="high",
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


# ---------------------------------------------------------------------------
# Rule 6: repeated_readme_or_docs
# ---------------------------------------------------------------------------

def rule_repeated_readme_or_docs(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Fires when documentation-pattern files (README*, CHANGELOG*, docs/**, *.md)
    are read 2 or more times in the same session.
    """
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
                rule_id="repeated_readme_or_docs",
                severity="low",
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


# ---------------------------------------------------------------------------
# Rule 7: large_terminal_output
# ---------------------------------------------------------------------------

def rule_large_terminal_output(events: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """
    Fires when a ToolFinished event has an output token count above the configured
    large_output_tokens_threshold. Large terminal outputs (test runs, builds, logs)
    flood the context with noise.
    """
    findings = []
    for e in events:
        if e.get("type") == "ToolFinished":
            meta = e.get("metadata", {}) or {}
            output_tokens = int(meta.get("output_tokens") or e.get("tokens_out") or 0)
            tool_name = meta.get("tool_name") or meta.get("name") or "unknown tool"

            if output_tokens > settings.large_output_tokens_threshold:
                findings.append(_make_finding(
                    rule_id="large_terminal_output",
                    severity="medium",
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


# ---------------------------------------------------------------------------
# Orchestrator
# ---------------------------------------------------------------------------

def run_all_rules(
    session_id: str,
    events: List[Dict[str, Any]],
    file_relevance_rows: List[Dict[str, Any]],
) -> List[Dict[str, Any]]:
    """
    Runs all 7 waste-detector rules against the same event + file_relevance data.
    Returns findings sorted by severity (high first) then estimated_wasted_tokens descending.
    Deterministic and side-effect-free: same input always produces same findings.
    """
    findings: List[Dict[str, Any]] = []
    findings.extend(rule_repeated_file_reads(events))
    findings.extend(rule_repeated_tool_calls(events))
    findings.extend(rule_repeated_grep_or_search(events))
    findings.extend(rule_unused_large_file(events, file_relevance_rows))
    findings.extend(rule_huge_lockfile_read(events))
    findings.extend(rule_repeated_readme_or_docs(events))
    findings.extend(rule_large_terminal_output(events))

    severity_weights = {"high": 3, "medium": 2, "low": 1}
    findings.sort(
        key=lambda f: (severity_weights.get(f.get("severity", "low"), 0), f.get("estimated_wasted_tokens", 0)),
        reverse=True,
    )
    return findings
