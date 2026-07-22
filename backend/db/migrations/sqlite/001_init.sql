-- Migration: 001_init.sql
-- Description: Create events and file_relevance tables and their indexes.

CREATE TABLE IF NOT EXISTS events (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    parent_id TEXT NULL REFERENCES events(id),
    type TEXT NOT NULL,  -- PromptStarted | PromptFinished | ToolStarted | ToolFinished | FileRead | ResponseFinished
    timestamp INTEGER NOT NULL,  -- unix ms
    duration_ms INTEGER NULL,
    tokens_in INTEGER NULL,
    tokens_out INTEGER NULL,
    metadata TEXT NULL  -- JSON blob
);

CREATE TABLE IF NOT EXISTS file_relevance (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    event_id TEXT NOT NULL REFERENCES events(id),
    file_path TEXT NOT NULL,
    tokens_cost INTEGER NOT NULL,
    symbol_overlap_score REAL NOT NULL,
    embedding_similarity_score REAL NOT NULL,
    relevance_score REAL NOT NULL,
    is_wasted BOOLEAN NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_events_session_id ON events(session_id);
CREATE INDEX IF NOT EXISTS idx_events_parent_id ON events(parent_id);
CREATE INDEX IF NOT EXISTS idx_file_relevance_session_id ON file_relevance(session_id);
