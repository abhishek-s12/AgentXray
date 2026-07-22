-- Migration: 004_waste_findings.sql
-- Description: Create waste_findings table for caching deterministic analysis results.

CREATE TABLE IF NOT EXISTS waste_findings (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    rule_id TEXT NOT NULL,
    severity TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    related_event_ids TEXT NOT NULL, -- JSON array
    estimated_wasted_tokens INTEGER NOT NULL,
    suggestion TEXT NOT NULL,
    computed_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_waste_findings_session_id ON waste_findings(session_id);
