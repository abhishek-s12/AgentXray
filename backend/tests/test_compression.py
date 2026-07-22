import pytest
from services.optimization.compression import run_compression_stage, estimate_compressed_size
from unittest.mock import patch

def test_estimate_compressed_size():
    assert estimate_compressed_size(1000) == 600

def test_heuristic_no_network():
    compressed_files = [
        {"file_path": "src/a.py", "tokens_cost": 1000, "effective_rank_score": 0.4}
    ]
    
    # We patch httpx.post to make sure it is never called in the heuristic path
    with patch("httpx.post") as mock_post:
        res = run_compression_stage(compressed_files, compress_with_llm=False)
        mock_post.assert_not_called()
        
        assert len(res) == 1
        assert res[0]["file_path"] == "src/a.py"
        assert res[0]["estimated_compressed_tokens"] == 600
        assert "Heuristic" in res[0]["summary"] or "compression" in res[0]["summary"]

def test_llm_requires_confirmation():
    compressed_files = [
        {"file_path": "src/a.py", "tokens_cost": 1000, "effective_rank_score": 0.4}
    ]
    
    with pytest.raises(ValueError, match="requires explicit 'confirm=True'"):
        run_compression_stage(compressed_files, compress_with_llm=True, confirm=False)

def test_llm_with_confirmation_mock():
    compressed_files = [
        {"file_path": "src/a.py", "tokens_cost": 1000, "effective_rank_score": 0.4}
    ]
    
    mock_files = {"src/a.py": "def hello():\n    print('hi')"}
    
    # We patch the Anthropic API call to return a mock response
    with patch("services.optimization.compression.compress_file_with_llm") as mock_llm_call:
        mock_llm_call.return_value = "Mocked LLM summary"
        
        res = run_compression_stage(compressed_files, compress_with_llm=True, confirm=True, mock_files=mock_files)
        
        mock_llm_call.assert_called_once_with("src/a.py", "def hello():\n    print('hi')")
        assert len(res) == 1
        assert res[0]["summary"] == "Mocked LLM summary"
