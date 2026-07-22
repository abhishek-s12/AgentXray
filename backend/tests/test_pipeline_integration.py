import pytest
import sqlite3
import json
from services.optimization.pipeline import run_optimization_pipeline
from db import SessionNotFoundError

def setup_mock_db():
    conn = sqlite3.connect(":memory:")
    conn.row_factory = sqlite3.Row
    
    # 1. Create tables
    conn.executescript(
        """
        CREATE TABLE events (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            parent_id TEXT NULL,
            type TEXT NOT NULL,
            timestamp INTEGER NOT NULL,
            duration_ms INTEGER NULL,
            tokens_in INTEGER NULL,
            tokens_out INTEGER NULL,
            metadata TEXT NULL,
            provider TEXT NOT NULL,
            model TEXT NULL
        );
        
        CREATE TABLE file_relevance (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL,
            event_id TEXT NOT NULL,
            file_path TEXT NOT NULL,
            tokens_cost INTEGER NOT NULL,
            symbol_overlap_score REAL NOT NULL,
            embedding_similarity_score REAL NOT NULL,
            relevance_score REAL NOT NULL,
            is_wasted BOOLEAN NOT NULL
        );
        
        CREATE TABLE provider_pricing (
            provider TEXT NOT NULL,
            model TEXT NOT NULL,
            input_price_per_million REAL NOT NULL,
            output_price_per_million REAL NOT NULL,
            reasoning_price_per_million REAL NULL,
            effective_from INTEGER NOT NULL,
            PRIMARY KEY (provider, model, effective_from)
        );
        """
    )
    
    # 2. Insert mock pricing data
    conn.execute(
        """
        INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, effective_from)
        VALUES ('anthropic', 'claude-3-5-sonnet-20241022', 3.0, 15.0, 0);
        """
    )
    conn.commit()
    return conn

def test_pipeline_nonexistent_session():
    conn = setup_mock_db()
    with pytest.raises(SessionNotFoundError):
        run_optimization_pipeline("non-existent", 1000, conn=conn)

def test_pipeline_integration_success():
    conn = setup_mock_db()
    session_id = "sess-integration-test"
    
    # Ingest events
    conn.execute(
        """
        INSERT INTO events (id, session_id, type, timestamp, metadata, provider, model)
        VALUES ('evt-1', ?, 'PromptStarted', 100000, '{"prompt": "Optimize this project"}', 'anthropic', 'claude-3-5-sonnet-20241022');
        """,
        (session_id,)
    )
    
    # Ingest file relevance
    # 1. Main file (high relevance, includes utils)
    conn.execute(
        """
        INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
        VALUES ('fr-1', ?, 'evt-1', 'src/main.py', 500, 0.8, 0.8, 0.8, 0);
        """,
        (session_id,)
    )
    # 2. Utils file (low base relevance, imported by main, gets boost)
    conn.execute(
        """
        INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
        VALUES ('fr-2', ?, 'evt-1', 'src/utils.py', 2500, 0.1, 0.1, 0.1, 1);
        """,
        (session_id,)
    )
    # 3. Readme file (low relevance, no boost)
    conn.execute(
        """
        INSERT INTO file_relevance (id, session_id, event_id, file_path, tokens_cost, symbol_overlap_score, embedding_similarity_score, relevance_score, is_wasted)
        VALUES ('fr-3', ?, 'evt-1', 'README.md', 600, 0.05, 0.05, 0.05, 1);
        """,
        (session_id,)
    )
    conn.commit()

    # Mock file contents for dependency analysis
    # main imports utils
    mock_files = {
        "src/main.py": "from utils import helper_function\nprint('starting main')",
        "src/utils.py": "def helper_function():\n    # this is a helper function\n    pass",
        "README.md": "# AgentXray Project"
    }

    # Run the pipeline with budget = 2000
    # Expected flow:
    # - main.py gets relevance 0.8, preliminary include. fits (500 tokens). budget becomes 1500.
    # - utils.py is imported by main.py, gets boost: 0.1 + (0.8 * 0.3) = 0.34.
    #   Since utils.py size is 2500 (>= 2000) and relevance is 0.34 (between 0.2 and 0.5), it becomes preliminary "compress".
    #   Compressed size = 2500 * 0.6 = 1500. Fits budget (1500). Remaining budget = 0.
    # - README.md relevance is 0.05 (< 0.2), no boost -> preliminary "exclude". Excluded for relevance.
    # Token savings:
    # original tokens = 500 (main) + 2500 (utils) + 600 (readme) = 3600
    # plan tokens = 500 (main) + 1500 (utils compressed) = 2000
    # savings = 3600 - 2000 = 1600 tokens
    # Cost savings:
    # original cost = (3600 / 1,000,000) * 3.0 = 0.0108
    # plan cost = (2000 / 1,000,000) * 3.0 = 0.006
    # cost savings = 0.0108 - 0.006 = 0.0048 USD
    plan = run_optimization_pipeline(
        session_id,
        token_budget=2000,
        compress_with_llm=False,
        conn=conn,
        mock_files=mock_files
    )

    assert plan["session_id"] == session_id
    assert plan["token_budget"] == 2000
    assert plan["estimated_token_savings"] == 1600
    assert plan["estimated_cost_savings_usd"] == pytest.approx(0.0048)
    
    assert plan["intent"]["intent_text"] == "Optimize this project"
    assert len(plan["dependency_graph"]["edges"]) == 1
    assert plan["dependency_graph"]["edges"][0] == {"from": "src/main.py", "to": "src/utils.py"}
    
    assert len(plan["included"]) == 1
    assert plan["included"][0]["file_path"] == "src/main.py"
    
    assert len(plan["compressed"]) == 1
    assert plan["compressed"][0]["file_path"] == "src/utils.py"
    assert plan["compressed"][0]["estimated_compressed_tokens"] == 1500
    
    # README.md should be in excluded
    assert len(plan["excluded"]) == 1
    assert plan["excluded"][0]["file_path"] == "README.md"
    assert plan["excluded"][0]["reason"] == "Excluded due to low relevance score"
