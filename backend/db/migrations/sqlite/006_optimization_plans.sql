-- Migration: 006_optimization_plans.sql
-- Description: Create optimization_plans table and index.

CREATE TABLE IF NOT EXISTS optimization_plans (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    token_budget INTEGER NOT NULL,
    compress_with_llm BOOLEAN NOT NULL,
    plan_json TEXT NOT NULL,
    estimated_token_savings INTEGER NOT NULL,
    estimated_cost_savings_usd REAL NOT NULL,
    created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_optimization_plans_session_id ON optimization_plans(session_id);
