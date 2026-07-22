import pytest
from services.optimization.file_ranking import rank_files
from config import settings

def test_rank_files_no_dependencies():
    rows = [
        {"file_path": "src/main.py", "relevance_score": 0.8, "tokens_cost": 100},
        {"file_path": "src/utils.py", "relevance_score": 0.1, "tokens_cost": 200},
    ]
    graph = {"edges": [], "warnings": []}

    res = rank_files(rows, graph)
    assert len(res) == 2
    
    main_res = next(r for r in res if r["file_path"] == "src/main.py")
    assert main_res["effective_rank_score"] == 0.8
    assert main_res["boosted_by_dependency"] is False

    utils_res = next(r for r in res if r["file_path"] == "src/utils.py")
    assert utils_res["effective_rank_score"] == 0.1
    assert utils_res["boosted_by_dependency"] is False

def test_rank_files_with_dependency_boost():
    rows = [
        {"file_path": "src/main.py", "relevance_score": 0.8, "tokens_cost": 100},
        {"file_path": "src/utils.py", "relevance_score": 0.1, "tokens_cost": 200},
    ]
    # main.py depends on utils.py (main imports utils)
    graph = {
        "edges": [{"from": "src/main.py", "to": "src/utils.py"}],
        "warnings": []
    }

    res = rank_files(rows, graph)
    
    main_res = next(r for r in res if r["file_path"] == "src/main.py")
    assert main_res["effective_rank_score"] == 0.8
    assert main_res["boosted_by_dependency"] is False

    # utils.py is depended on by main.py, so it should get a boost of main's relevance (0.8) * boost_factor (0.3) = 0.24
    # 0.1 + 0.24 = 0.34
    utils_res = next(r for r in res if r["file_path"] == "src/utils.py")
    assert utils_res["effective_rank_score"] == pytest.approx(0.1 + (0.8 * settings.dependency_boost_factor))
    assert utils_res["boosted_by_dependency"] is True
