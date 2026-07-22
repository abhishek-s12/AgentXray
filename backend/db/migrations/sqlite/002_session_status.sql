-- Migration: 002_session_status.sql
-- Description: Create session_status table to track live vs ended sessions.

CREATE TABLE IF NOT EXISTS session_status (
    session_id TEXT PRIMARY KEY,
    started_at INTEGER NOT NULL,
    last_event_at INTEGER NOT NULL,
    ended_at INTEGER NULL,
    is_live BOOLEAN GENERATED ALWAYS AS (ended_at IS NULL) STORED
);
