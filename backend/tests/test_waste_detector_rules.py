"""
Tests for Waste Detector Rules (Phase 4)

For each of the 7 rules, this file provides:
- One fixture that SHOULD trigger the rule (at or above threshold)
- One fixture that should NOT trigger the rule (below threshold)

These tests are the product's credibility — every boundary condition is tested explicitly.
"""
import pytest
from services.waste_detector import (
    rule_repeated_file_reads,
    rule_repeated_tool_calls,
    rule_repeated_grep_or_search,
    rule_unused_large_file,
    rule_huge_lockfile_read,
    rule_repeated_readme_or_docs,
    rule_large_terminal_output,
)


# ---------------------------------------------------------------------------
# Rule 1: repeated_file_reads  (threshold: 3+ reads)
# ---------------------------------------------------------------------------

def _file_read_event(id_, path, tokens=100, ts=1000):
    return {
        "id": id_,
        "type": "FileRead",
        "timestamp": ts,
        "tokens_in": tokens,
        "metadata": {"file_path": path},
    }


def test_repeated_file_reads_triggers_at_3():
    """3 reads of the same file should fire the rule."""
    events = [
        _file_read_event("e1", "src/utils.py", ts=1000),
        _file_read_event("e2", "src/utils.py", ts=2000),
        _file_read_event("e3", "src/utils.py", ts=3000),
    ]
    findings = rule_repeated_file_reads(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_file_reads"
    assert set(findings[0]["related_event_ids"]) == {"e1", "e2", "e3"}


def test_repeated_file_reads_does_not_trigger_at_2():
    """Only 2 reads of the same file should NOT fire the rule (threshold is 3)."""
    events = [
        _file_read_event("e1", "src/utils.py", ts=1000),
        _file_read_event("e2", "src/utils.py", ts=2000),
    ]
    findings = rule_repeated_file_reads(events)
    assert findings == []


# ---------------------------------------------------------------------------
# Rule 2: repeated_tool_calls  (threshold: 3+ identical tool+args)
# ---------------------------------------------------------------------------

def _tool_started(id_, tool_name, args, ts=1000):
    return {
        "id": id_,
        "type": "ToolStarted",
        "timestamp": ts,
        "metadata": {"tool_name": tool_name, "args": args},
    }


def test_repeated_tool_calls_triggers_at_3():
    """3 calls to the same tool with identical args should fire."""
    events = [
        _tool_started("e1", "read_file", {"path": "x.py"}, ts=1000),
        _tool_started("e2", "read_file", {"path": "x.py"}, ts=2000),
        _tool_started("e3", "read_file", {"path": "x.py"}, ts=3000),
    ]
    findings = rule_repeated_tool_calls(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_tool_calls"


def test_repeated_tool_calls_does_not_trigger_at_2():
    """Only 2 identical tool calls should NOT fire."""
    events = [
        _tool_started("e1", "read_file", {"path": "x.py"}, ts=1000),
        _tool_started("e2", "read_file", {"path": "x.py"}, ts=2000),
    ]
    findings = rule_repeated_tool_calls(events)
    assert findings == []


def test_repeated_tool_calls_different_args_no_trigger():
    """Same tool, different args → not a repeated call."""
    events = [
        _tool_started("e1", "read_file", {"path": "x.py"}, ts=1000),
        _tool_started("e2", "read_file", {"path": "y.py"}, ts=2000),
        _tool_started("e3", "read_file", {"path": "z.py"}, ts=3000),
    ]
    findings = rule_repeated_tool_calls(events)
    assert findings == []


# ---------------------------------------------------------------------------
# Rule 3: repeated_grep_or_search  (threshold: 2+ identical queries)
# ---------------------------------------------------------------------------

def _search_tool(id_, tool_name, query, ts=1000):
    return {
        "id": id_,
        "type": "ToolStarted",
        "timestamp": ts,
        "metadata": {"tool_name": tool_name, "args": {"query": query}},
    }


def test_repeated_grep_triggers_at_2():
    """2 identical search queries should fire."""
    events = [
        _search_tool("e1", "grep", "def handle_request", ts=1000),
        _search_tool("e2", "search", "def handle_request", ts=2000),
    ]
    findings = rule_repeated_grep_or_search(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_grep_or_search"


def test_repeated_grep_does_not_trigger_for_different_queries():
    """Different search queries should NOT fire."""
    events = [
        _search_tool("e1", "grep", "def handle_request", ts=1000),
        _search_tool("e2", "grep", "class UserModel", ts=2000),
    ]
    findings = rule_repeated_grep_or_search(events)
    assert findings == []


def test_repeated_grep_case_insensitive():
    """Query matching should be case-insensitive."""
    events = [
        _search_tool("e1", "grep", "TODO", ts=1000),
        _search_tool("e2", "grep", "todo", ts=2000),
    ]
    findings = rule_repeated_grep_or_search(events)
    assert len(findings) == 1


# ---------------------------------------------------------------------------
# Rule 4: unused_large_file  (tokens > 2000 AND relevance < 0.2)
# ---------------------------------------------------------------------------

def _fr_row(file_path, tokens_cost, relevance_score, is_wasted=False):
    return {
        "file_path": file_path,
        "tokens_cost": tokens_cost,
        "relevance_score": relevance_score,
        "is_wasted": is_wasted,
    }


def test_unused_large_file_triggers():
    """File with tokens_cost > 2000 and relevance < 0.2 should fire."""
    events = [_file_read_event("e1", "big_file.py", tokens=2500)]
    fr = [_fr_row("big_file.py", 2500, 0.05, is_wasted=True)]
    findings = rule_unused_large_file(events, fr)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "unused_large_file"
    assert findings[0]["severity"] == "high"


def test_unused_large_file_does_not_trigger_when_relevant():
    """Large file with high relevance should NOT fire."""
    events = [_file_read_event("e1", "big_file.py", tokens=2500)]
    fr = [_fr_row("big_file.py", 2500, 0.85)]
    findings = rule_unused_large_file(events, fr)
    assert findings == []


def test_unused_large_file_does_not_trigger_at_threshold_exactly():
    """tokens_cost == 2000 (not strictly greater) should NOT fire."""
    events = [_file_read_event("e1", "edge.py", tokens=2000)]
    fr = [_fr_row("edge.py", 2000, 0.05, is_wasted=True)]
    findings = rule_unused_large_file(events, fr)
    assert findings == []


# ---------------------------------------------------------------------------
# Rule 5: huge_lockfile_read
# ---------------------------------------------------------------------------

def test_huge_lockfile_read_triggers():
    """Reading package-lock.json with high token cost should fire."""
    events = [
        {
            "id": "e1",
            "type": "FileRead",
            "timestamp": 1000,
            "tokens_in": 3000,
            "metadata": {"file_path": "package-lock.json", "tokens": 3000},
        }
    ]
    findings = rule_huge_lockfile_read(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "huge_lockfile_read"
    assert findings[0]["severity"] == "high"


def test_huge_lockfile_read_does_not_trigger_for_normal_files():
    """Regular source file should NOT fire."""
    events = [
        {
            "id": "e1",
            "type": "FileRead",
            "timestamp": 1000,
            "tokens_in": 3000,
            "metadata": {"file_path": "src/main.py", "tokens": 3000},
        }
    ]
    findings = rule_huge_lockfile_read(events)
    assert findings == []


def test_huge_lockfile_read_does_not_trigger_below_threshold():
    """Lockfile read below token threshold should NOT fire."""
    events = [
        {
            "id": "e1",
            "type": "FileRead",
            "timestamp": 1000,
            "tokens_in": 100,
            "metadata": {"file_path": "yarn.lock", "tokens": 100},
        }
    ]
    findings = rule_huge_lockfile_read(events)
    assert findings == []


def test_huge_lockfile_all_lockfile_types():
    """All configured lockfile types should be detected."""
    lockfiles = ["yarn.lock", "Cargo.lock", "poetry.lock", "pnpm-lock.yaml"]
    for lockfile in lockfiles:
        events = [
            {
                "id": "e1",
                "type": "FileRead",
                "timestamp": 1000,
                "tokens_in": 5000,
                "metadata": {"file_path": lockfile, "tokens": 5000},
            }
        ]
        findings = rule_huge_lockfile_read(events)
        assert len(findings) == 1, f"Expected trigger for {lockfile}"


# ---------------------------------------------------------------------------
# Rule 6: repeated_readme_or_docs  (threshold: 2+ reads)
# ---------------------------------------------------------------------------

def test_repeated_readme_triggers():
    """README.md read 2+ times should fire."""
    events = [
        _file_read_event("e1", "README.md", ts=1000),
        _file_read_event("e2", "README.md", ts=2000),
    ]
    findings = rule_repeated_readme_or_docs(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_readme_or_docs"


def test_repeated_readme_does_not_trigger_once():
    """README.md read only once should NOT fire."""
    events = [
        _file_read_event("e1", "README.md", ts=1000),
    ]
    findings = rule_repeated_readme_or_docs(events)
    assert findings == []


def test_repeated_readme_triggers_for_changelog():
    """CHANGELOG.md read twice should fire."""
    events = [
        _file_read_event("e1", "CHANGELOG.md", ts=1000),
        _file_read_event("e2", "CHANGELOG.md", ts=2000),
    ]
    findings = rule_repeated_readme_or_docs(events)
    assert len(findings) == 1


def test_repeated_readme_does_not_trigger_for_source():
    """Reading source files multiple times should NOT fire this rule."""
    events = [
        _file_read_event("e1", "src/main.py", ts=1000),
        _file_read_event("e2", "src/main.py", ts=2000),
    ]
    findings = rule_repeated_readme_or_docs(events)
    assert findings == []


# ---------------------------------------------------------------------------
# Rule 7: large_terminal_output  (threshold: > 5000 output tokens)
# ---------------------------------------------------------------------------

def _tool_finished(id_, tool_name, output_tokens, ts=1000):
    return {
        "id": id_,
        "type": "ToolFinished",
        "timestamp": ts,
        "tokens_out": output_tokens,
        "metadata": {"tool_name": tool_name, "output_tokens": output_tokens},
    }


def test_large_terminal_output_triggers():
    """ToolFinished with > 5000 output tokens should fire."""
    events = [_tool_finished("e1", "run_tests", 6000)]
    findings = rule_large_terminal_output(events)
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "large_terminal_output"
    assert findings[0]["severity"] == "medium"
    assert findings[0]["estimated_wasted_tokens"] == 1000  # 6000 - 5000 threshold


def test_large_terminal_output_does_not_trigger_at_threshold():
    """Exactly 5000 output tokens should NOT fire (threshold is strictly greater)."""
    events = [_tool_finished("e1", "run_tests", 5000)]
    findings = rule_large_terminal_output(events)
    assert findings == []


def test_large_terminal_output_does_not_trigger_below_threshold():
    """Output tokens below threshold should NOT fire."""
    events = [_tool_finished("e1", "run_tests", 100)]
    findings = rule_large_terminal_output(events)
    assert findings == []
