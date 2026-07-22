import os
import tempfile
import sqlite3
import pytest
from db import SessionRepository
from migrations.run_migrations import run_migrations
from services.replay import compute_replay_page, encode_cursor, decode_cursor

@pytest.fixture
def temp_repo():
    """Creates a temporary database, runs migrations, and returns a SessionRepository."""
    db_fd, db_path = tempfile.mkstemp()
    os.close(db_fd)
    
    # Run all migrations
    run_migrations(db_path)
    
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    # Configure busy timeout and check_same_thread for test harness safety
    conn.execute("PRAGMA busy_timeout = 5000;")
    
    yield SessionRepository(conn)
    
    conn.close()
    try:
        os.unlink(db_path)
    except OSError:
        pass


def test_cursor_encoding_decoding():
    cursor = encode_cursor(1710000000000, "evt-xyz")
    assert isinstance(cursor, str)
    
    ts, eid = decode_cursor(cursor)
    assert ts == 1710000000000
    assert eid == "evt-xyz"

    with pytest.raises(ValueError):
        decode_cursor("invalid-base64-string!!")


def test_compute_replay_page_math(temp_repo):
    session_id = "test-session-math"
    
    # Insert test events
    # We insert events out of order to verify sorting logic works as expected
    temp_repo.conn.executemany(
        """
        INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        [
            ("evt-2", session_id, "evt-1", "FileRead", 2000, None, None, None, '{"file_path": "src/main.py"}'),
            ("evt-1", session_id, None, "PromptStarted", 1000, None, 1000, None, '{"prompt": "hi"}'),
            ("evt-3", session_id, "evt-1", "FileRead", 2000, None, None, None, '{"file_path": "src/utils.py"}'),
            ("evt-4", session_id, "evt-1", "ResponseFinished", 3000, 500, None, 500, '{"response": "ok"}'),
        ]
    )

    # Insert file relevance mapping to events
    temp_repo.conn.executemany(
        """
        INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        [
            ("rel-1", session_id, "evt-2", "src/main.py", 2000, 0.8, 0.7, 0.75, 0),
            ("rel-2", session_id, "evt-3", "src/utils.py", 8000, 0.0, 0.1, 0.05, 1),
        ]
    )

    # Compute page
    res = compute_replay_page(
        session_id=session_id,
        cursor=None,
        limit=10,
        event_types=None,
        start_time=None,
        end_time=None,
        repo=temp_repo
    )

    events = res["events"]
    assert len(events) == 4

    # Assert sort order: timestamp ASC, id ASC
    # Sorted order should be: evt-1 (1000), evt-2 (2000), evt-3 (2000), evt-4 (3000)
    assert events[0]["id"] == "evt-1"
    assert events[1]["id"] == "evt-2"
    assert events[2]["id"] == "evt-3"
    assert events[3]["id"] == "evt-4"

    # Assert cumulative running totals computed at read time
    # Step 1: PromptStarted (1000 tokens_in)
    assert events[0]["cumulative_tokens_in"] == 1000
    assert events[0]["cumulative_tokens_out"] == 0
    assert events[0]["cumulative_wasted_pct"] == 0.0

    # Step 2: FileRead main.py (tokens_cost=2000, is_wasted=False)
    assert events[1]["cumulative_tokens_in"] == 1000
    assert events[1]["cumulative_tokens_out"] == 0
    assert events[1]["cumulative_wasted_pct"] == 0.0

    # Step 3: FileRead utils.py (tokens_cost=8000, is_wasted=True)
    # Total relevance cost so far = 2000 + 8000 = 10000. Wasted cost = 8000.
    # Wasted % = 8000 / 10000 * 100 = 80.0
    assert events[2]["cumulative_tokens_in"] == 1000
    assert events[2]["cumulative_tokens_out"] == 0
    assert events[2]["cumulative_wasted_pct"] == 80.0

    # Step 4: ResponseFinished (500 tokens_out)
    assert events[3]["cumulative_tokens_in"] == 1000
    assert events[3]["cumulative_tokens_out"] == 500
    assert events[3]["cumulative_wasted_pct"] == 80.0


def test_timestamp_tie_cursor_logic(temp_repo):
    session_id = "test-session-ties"
    
    # 3 events sharing the exact same millisecond timestamp: 2000
    temp_repo.conn.executemany(
        """
        INSERT INTO events (id, session_id, parent_id, type, timestamp, duration_ms, tokens_in, tokens_out, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);
        """,
        [
            ("evt-c", session_id, None, "FileRead", 2000, None, None, None, "{}"),
            ("evt-a", session_id, None, "FileRead", 2000, None, None, None, "{}"),
            ("evt-b", session_id, None, "FileRead", 2000, None, None, None, "{}"),
            ("evt-d", session_id, None, "FileRead", 3000, None, None, None, "{}"),
        ]
    )

    # Fetch page 1 with limit=2 (starts from scratch)
    res1 = compute_replay_page(
        session_id=session_id,
        cursor=None,
        limit=2,
        event_types=None,
        start_time=None,
        end_time=None,
        repo=temp_repo
    )
    
    events1 = res1["events"]
    assert len(events1) == 2
    # Sorted by timestamp ASC, id ASC -> [evt-a, evt-b]
    assert events1[0]["id"] == "evt-a"
    assert events1[1]["id"] == "evt-b"
    assert res1["next_cursor"] is not None

    # Retrieve next page using the cursor from the last event of page 1 (evt-b)
    res2 = compute_replay_page(
        session_id=session_id,
        cursor=res1["next_cursor"],
        limit=2,
        event_types=None,
        start_time=None,
        end_time=None,
        repo=temp_repo
    )

    events2 = res2["events"]
    assert len(events2) == 2
    # Compound comparison must fetch [evt-c, evt-d]
    assert events2[0]["id"] == "evt-c"
    assert events2[1]["id"] == "evt-d"
    assert res2["next_cursor"] is None
