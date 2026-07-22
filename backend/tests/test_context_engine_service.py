"""
Tests for Context Engine Service (Phase 4)

Covers:
- Empty session (no context events) → empty timeline, no peak
- Single ContextAdded (no remove) → item stays open
- Matched add → remove pair: duration_ms, remove_reason, running total
- Item re-added after removal → two distinct timeline entries
- Peak tracking: verifies peak_context_tokens and peak_context_at
- Graph aggregation by item_type
"""
import pytest
from services.context_engine import build_context_timeline, build_context_graph


def _add_event(id_, item_ref, item_type, tokens, reason, ts):
    return {
        "id": id_,
        "type": "ContextAdded",
        "timestamp": ts,
        "metadata": {
            "item_ref": item_ref,
            "item_type": item_type,
            "tokens": tokens,
            "reason": reason,
        },
    }


def _remove_event(id_, item_ref, item_type, tokens_freed, reason, ts):
    return {
        "id": id_,
        "type": "ContextRemoved",
        "timestamp": ts,
        "metadata": {
            "item_ref": item_ref,
            "item_type": item_type,
            "tokens_freed": tokens_freed,
            "reason": reason,
        },
    }


def test_empty_context_timeline():
    """Session with no ContextAdded/Removed events returns empty timeline."""
    events = [
        {"id": "e1", "type": "FileRead", "timestamp": 1000, "metadata": {"file_path": "main.py"}},
    ]
    result = build_context_timeline("sess-1", events)
    assert result["session_id"] == "sess-1"
    assert result["timeline"] == []
    assert result["context_size_over_time"] == []
    assert result["peak_context_tokens"] == 0
    assert result["peak_context_at"] is None


def test_single_add_no_remove():
    """A single ContextAdded with no corresponding remove → item stays open (removed_at=None)."""
    events = [
        _add_event("a1", "main.py", "file", 500, "symbol lookup", 1000),
    ]
    result = build_context_timeline("sess-1", events)
    assert len(result["timeline"]) == 1
    entry = result["timeline"][0]
    assert entry["item_ref"] == "main.py"
    assert entry["item_type"] == "file"
    assert entry["tokens"] == 500
    assert entry["entered_at"] == 1000
    assert entry["removed_at"] is None
    assert entry["duration_ms"] is None
    assert entry["add_reason"] == "symbol lookup"

    assert result["peak_context_tokens"] == 500
    assert result["peak_context_at"] == 1000
    assert result["context_size_over_time"] == [{"timestamp": 1000, "total_tokens_in_context": 500}]


def test_matched_add_remove_pair():
    """ContextAdded followed by ContextRemoved correctly sets removed_at, duration_ms, remove_reason."""
    events = [
        _add_event("a1", "utils.py", "file", 800, "editing", 1000),
        _remove_event("r1", "utils.py", "file", 800, "evicted_lru", 2500),
    ]
    result = build_context_timeline("sess-1", events)
    assert len(result["timeline"]) == 1
    entry = result["timeline"][0]
    assert entry["removed_at"] == 2500
    assert entry["duration_ms"] == 1500
    assert entry["remove_reason"] == "evicted_lru"

    # Running total: +800 at 1000, -800 at 2500 → 0
    size_over_time = result["context_size_over_time"]
    assert size_over_time[0] == {"timestamp": 1000, "total_tokens_in_context": 800}
    assert size_over_time[1] == {"timestamp": 2500, "total_tokens_in_context": 0}

    assert result["peak_context_tokens"] == 800
    assert result["peak_context_at"] == 1000


def test_readd_after_eviction_creates_two_distinct_entries():
    """
    File added, removed, then re-added → two separate timeline entries (not merged).
    A file re-read after eviction is a meaningfully different event from continuous residency.
    """
    events = [
        _add_event("a1", "schema.py", "file", 600, "initial read", 1000),
        _remove_event("r1", "schema.py", "file", 600, "compressed", 2000),
        _add_event("a2", "schema.py", "file", 600, "re-read after compress", 3000),
    ]
    result = build_context_timeline("sess-1", events)
    assert len(result["timeline"]) == 2

    first = result["timeline"][0]
    assert first["entered_at"] == 1000
    assert first["removed_at"] == 2000
    assert first["duration_ms"] == 1000

    second = result["timeline"][1]
    assert second["entered_at"] == 3000
    assert second["removed_at"] is None  # still open

    # Running total: +600 → 0 → +600
    sizes = result["context_size_over_time"]
    assert sizes[0]["total_tokens_in_context"] == 600
    assert sizes[1]["total_tokens_in_context"] == 0
    assert sizes[2]["total_tokens_in_context"] == 600


def test_peak_tracking_across_multiple_items():
    """Peak is captured correctly when multiple items are simultaneously in context."""
    events = [
        _add_event("a1", "file1.py", "file", 1000, "r1", 100),
        _add_event("a2", "file2.py", "file", 2000, "r2", 200),   # peak here: 3000
        _remove_event("r1", "file1.py", "file", 1000, "session_ended", 300),
        _add_event("a3", "file3.py", "file", 500, "r3", 400),    # 1500 total
    ]
    result = build_context_timeline("sess-1", events)
    assert result["peak_context_tokens"] == 3000
    assert result["peak_context_at"] == 200


def test_context_graph_aggregation():
    """build_context_graph produces correct per-type aggregation stats."""
    timeline = [
        {"item_type": "file", "tokens": 1000, "duration_ms": 2000, "removed_at": 2000},
        {"item_type": "file", "tokens": 500, "duration_ms": None, "removed_at": None},   # still active
        {"item_type": "tool_output", "tokens": 300, "duration_ms": 500, "removed_at": 500},
    ]
    result = build_context_graph(timeline)
    by_type_map = {r["item_type"]: r for r in result["by_type"]}

    file_stats = by_type_map["file"]
    assert file_stats["total_items"] == 2
    assert file_stats["total_tokens"] == 1500
    assert file_stats["avg_duration_ms"] == 2000.0   # only one has a duration
    assert file_stats["still_active_count"] == 1

    tool_stats = by_type_map["tool_output"]
    assert tool_stats["total_items"] == 1
    assert tool_stats["total_tokens"] == 300
    assert tool_stats["avg_duration_ms"] == 500.0
    assert tool_stats["still_active_count"] == 0


def test_context_graph_empty_timeline():
    """Empty timeline produces empty by_type list."""
    result = build_context_graph([])
    assert result == {"by_type": []}
