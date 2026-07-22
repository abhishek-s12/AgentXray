import pytest
from services.optimization.dependency_analysis import analyze_dependencies, resolve_relative_import

def test_resolve_relative_import():
    res = resolve_relative_import("src/components/Table.tsx", "../utils")
    assert res == "src/utils"

def test_analyze_dependencies_simple_python():
    file_paths = ["src/main.py", "src/db.py"]
    mock_files = {
        "src/main.py": "from db import get_db_connection\nprint('hello')",
        "src/db.py": "import sqlite3\nprint('db')",
    }

    res = analyze_dependencies(file_paths, mock_files=mock_files)
    assert res["edges"] == [{"from": "src/main.py", "to": "src/db.py"}]
    assert res["warnings"] == []

def test_analyze_dependencies_relative_js():
    file_paths = ["src/components/Table.tsx", "src/utils.ts"]
    mock_files = {
        "src/components/Table.tsx": "import { format } from '../utils';\nexport ...",
        "src/utils.ts": "export function format() {}",
    }

    res = analyze_dependencies(file_paths, mock_files=mock_files)
    assert res["edges"] == [{"from": "src/components/Table.tsx", "to": "src/utils.ts"}]
    assert res["warnings"] == []

def test_analyze_dependencies_cycle_detection():
    file_paths = ["src/a.py", "src/b.py", "src/c.py"]
    mock_files = {
        "src/a.py": "import b",
        "src/b.py": "import c",
        "src/c.py": "import a",
    }

    res = analyze_dependencies(file_paths, mock_files=mock_files)
    # The edges should cover the cycle
    expected_edges = [
        {"from": "src/a.py", "to": "src/b.py"},
        {"from": "src/b.py", "to": "src/c.py"},
        {"from": "src/c.py", "to": "src/a.py"},
    ]
    # Check that edges exist (order doesn't matter)
    for edge in expected_edges:
        assert edge in res["edges"]

    # There should be a cycle warning
    assert len(res["warnings"]) > 0
    assert any("Cycle detected" in w for w in res["warnings"])
    assert any("src/a.py" in w and "src/b.py" in w and "src/c.py" in w for w in res["warnings"])
