"""
Context Engine Service - Phase 4

Reconstructs the context window timeline for a session from ContextAdded
and ContextRemoved events. Computed on read (not materialized) for the same
reasons as Phase 3's cumulative replay math: no cache invalidation complexity
at current scale.

Each ContextAdded event is paired with its subsequent ContextRemoved by
item_ref. If an item_ref is added, removed, then added again, these are
treated as distinct timeline entries — a file re-read after eviction is a
meaningfully different event from continuous residency.

SDK NOTE (Phase 4 follow-up): The AgentXray SDK requires a new helper:
    record_context_change(item_type, item_ref, tokens, added: bool, reason: str)
This emits ContextAdded / ContextRemoved events with the expected metadata
structure. It is NOT automatically wired up yet — this must be added to
the SDK as a Phase 4 SDK follow-up task.
"""
from typing import List, Dict, Any, Optional


def build_context_timeline(session_id: str, events: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Reconstructs the full context window timeline from a session's events.

    Returns a dict with:
      - timeline: list of context window entries (add + remove pairings)
      - context_size_over_time: running total per add/remove event
      - peak_context_tokens: maximum observed context size
      - peak_context_at: timestamp of that peak
    """
    # Filter only context-related events, preserving order
    context_events = [
        e for e in events
        if e.get("type") in ("ContextAdded", "ContextRemoved")
    ]

    # Running total for the context window size
    running_total = 0
    context_size_over_time: List[Dict[str, int]] = []
    peak_context_tokens = 0
    peak_context_at: Optional[int] = None

    # Build timeline by matching ContextAdded → ContextRemoved pairs per item_ref.
    # We keep a queue per item_ref so re-added items create distinct entries.
    # Each slot: {"timeline_entry": dict, "still_open": bool}
    pending: Dict[str, List[Dict[str, Any]]] = {}  # item_ref → list of open entries

    timeline: List[Dict[str, Any]] = []

    for event in context_events:
        meta = event.get("metadata", {}) or {}
        event_type = event.get("type")
        ts = event.get("timestamp", 0)
        item_ref = meta.get("item_ref", "")
        item_type = meta.get("item_type", "")

        if event_type == "ContextAdded":
            tokens = int(meta.get("tokens", 0))
            reason = meta.get("reason", "")

            entry: Dict[str, Any] = {
                "item_ref": item_ref,
                "item_type": item_type,
                "entered_at": ts,
                "removed_at": None,
                "duration_ms": None,
                "tokens": tokens,
                "add_reason": reason,
                "remove_reason": None,
            }
            timeline.append(entry)

            # Track open entries for this item_ref so we can pair removes correctly
            if item_ref not in pending:
                pending[item_ref] = []
            pending[item_ref].append(entry)

            # Update running total
            running_total += tokens
            context_size_over_time.append({"timestamp": ts, "total_tokens_in_context": running_total})

            if running_total > peak_context_tokens:
                peak_context_tokens = running_total
                peak_context_at = ts

        elif event_type == "ContextRemoved":
            tokens_freed = int(meta.get("tokens_freed", 0))
            remove_reason = meta.get("reason", "")

            # Pair with the oldest open ContextAdded for this item_ref (FIFO)
            open_entries = pending.get(item_ref, [])
            matched_entry: Optional[Dict[str, Any]] = None
            for pending_entry in open_entries:
                if pending_entry.get("removed_at") is None:
                    matched_entry = pending_entry
                    break

            if matched_entry is not None:
                matched_entry["removed_at"] = ts
                matched_entry["remove_reason"] = remove_reason
                if matched_entry.get("entered_at") is not None:
                    matched_entry["duration_ms"] = ts - matched_entry["entered_at"]
                # Remove from pending list
                open_entries.remove(matched_entry)
                if not open_entries:
                    del pending[item_ref]

            # Update running total with freed tokens
            running_total = max(0, running_total - tokens_freed)
            context_size_over_time.append({"timestamp": ts, "total_tokens_in_context": running_total})

    return {
        "session_id": session_id,
        "timeline": timeline,
        "context_size_over_time": context_size_over_time,
        "peak_context_tokens": peak_context_tokens,
        "peak_context_at": peak_context_at,
    }


def build_context_graph(timeline: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Aggregates context timeline by item_type for a "where is my context budget
    going?" breakdown.

    NOTE: A true dependency/reference graph between context items (e.g. "this file
    was added because that grep found it") requires call-graph data from Tree-sitter
    static analysis, which is out of scope for Phase 4. This is the simple
    aggregate stats view only; the full dependency graph belongs with the File
    Analyzer work in a later phase.
    """
    stats: Dict[str, Dict[str, Any]] = {}

    for entry in timeline:
        item_type = entry.get("item_type", "unknown")
        if item_type not in stats:
            stats[item_type] = {
                "item_type": item_type,
                "total_items": 0,
                "total_tokens": 0,
                "duration_sum_ms": 0,
                "duration_count": 0,
                "still_active_count": 0,
            }

        s = stats[item_type]
        s["total_items"] += 1
        s["total_tokens"] += entry.get("tokens", 0)

        duration_ms = entry.get("duration_ms")
        if duration_ms is not None:
            s["duration_sum_ms"] += duration_ms
            s["duration_count"] += 1

        if entry.get("removed_at") is None:
            s["still_active_count"] += 1

    by_type = []
    for s in stats.values():
        count = s["duration_count"]
        by_type.append({
            "item_type": s["item_type"],
            "total_items": s["total_items"],
            "total_tokens": s["total_tokens"],
            "avg_duration_ms": (s["duration_sum_ms"] / count) if count > 0 else None,
            "still_active_count": s["still_active_count"],
        })

    return {"by_type": by_type}
