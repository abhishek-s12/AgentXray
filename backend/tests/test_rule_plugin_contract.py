import pytest
from plugins.registry import plugin_registry
from services.waste_detector import run_all_rules

def test_all_seven_rules_registered():
    expected_rules = {
        "repeated_file_reads",
        "repeated_tool_calls",
        "repeated_grep_or_search",
        "unused_large_file",
        "huge_lockfile_read",
        "repeated_readme_or_docs",
        "large_terminal_output"
    }
    registered = set(plugin_registry.analysis_rules.keys())
    assert expected_rules.issubset(registered)

def test_rule_plugin_contract_repeated_file_reads():
    rule = plugin_registry.analysis_rules.get("repeated_file_reads")
    assert rule is not None
    
    events = [
        {"id": "e1", "type": "FileRead", "timestamp": 1000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
        {"id": "e2", "type": "FileRead", "timestamp": 2000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
        {"id": "e3", "type": "FileRead", "timestamp": 3000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
    ]
    findings = rule.evaluate(events, [])
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_file_reads"
    assert set(findings[0]["related_event_ids"]) == {"e1", "e2", "e3"}

def test_run_all_rules_via_orchestrator():
    # Verify that run_all_rules orchestrates all rule evaluations correctly
    events = [
        {"id": "e1", "type": "FileRead", "timestamp": 1000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
        {"id": "e2", "type": "FileRead", "timestamp": 2000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
        {"id": "e3", "type": "FileRead", "timestamp": 3000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
    ]
    findings = run_all_rules(session_id="session-test", events=events, file_relevance_rows=[])
    assert len(findings) == 1
    assert findings[0]["rule_id"] == "repeated_file_reads"
