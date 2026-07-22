-- Migration: 005_multi_provider.sql
-- Description: Support multiple providers, model-specific pricing, and reasoning tokens.

ALTER TABLE events ADD COLUMN provider TEXT NOT NULL DEFAULT 'anthropic';
ALTER TABLE events ADD COLUMN model TEXT NULL;
ALTER TABLE events ADD COLUMN reasoning_tokens INTEGER NULL;

UPDATE events SET provider = 'anthropic';

CREATE INDEX IF NOT EXISTS idx_events_session_provider ON events(session_id, provider);

CREATE TABLE IF NOT EXISTS provider_pricing (
    provider TEXT NOT NULL,
    model TEXT NOT NULL,
    input_price_per_million REAL NOT NULL,
    output_price_per_million REAL NOT NULL,
    reasoning_price_per_million REAL NULL,
    effective_from INTEGER NOT NULL, -- unix ms timestamp
    PRIMARY KEY (provider, model, effective_from)
);

-- Seed pricing table with initial values. effective_from = 0 covers all historical data.
-- Comment: This table should be updated via scripts/update_pricing.py when prices change, not via code deploys.
-- Supersede older rows by adding new rows with a newer effective_from timestamp.

-- Anthropic
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('anthropic', 'claude-sonnet-4-6', 3.00, 15.00, NULL, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('anthropic', 'claude-opus-4-6', 15.00, 75.00, NULL, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('anthropic', 'default', 3.00, 15.00, NULL, 0);

-- OpenAI
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('openai', 'gpt-5', 5.00, 15.00, 15.00, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('openai', 'gpt-5-mini', 0.15, 0.60, 0.60, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('openai', 'default', 5.00, 15.00, 15.00, 0);

-- Gemini
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('gemini', 'gemini-3-pro', 1.25, 3.75, NULL, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('gemini', 'gemini-3-flash', 0.075, 0.30, NULL, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('gemini', 'default', 1.25, 3.75, NULL, 0);

-- Ollama / local
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('ollama', 'local', 0.0, 0.0, NULL, 0);
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('ollama', 'default', 0.0, 0.0, NULL, 0);

-- Custom / unknown default
INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
VALUES ('custom', 'default', 0.0, 0.0, NULL, 0);
