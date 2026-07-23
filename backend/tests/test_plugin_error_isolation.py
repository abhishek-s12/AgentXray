import pytest
from plugins.registry import plugin_registry
from plugins.interfaces.analysis_rule import WasteDetectorRule
from plugins.interfaces.exporter import Exporter
from services.waste_detector import run_all_rules

class BrokenRule(WasteDetectorRule):
    rule_id = "broken_rule"
    default_severity = "high"
    PLUGIN_API_VERSION = "1.0"

    def evaluate(self, events, file_relevance):
        raise ValueError("Simulated rule failure")

def test_broken_rule_does_not_affect_others():
    # Register the broken rule
    broken = BrokenRule()
    plugin_registry.analysis_rules["broken_rule"] = broken
    
    try:
        events = [
            {"id": "e1", "type": "FileRead", "timestamp": 1000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
            {"id": "e2", "type": "FileRead", "timestamp": 2000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
            {"id": "e3", "type": "FileRead", "timestamp": 3000, "tokens_in": 100, "metadata": {"file_path": "src/utils.py"}},
        ]
        findings = run_all_rules("session-test", events, [])
        
        # The broken rule should be caught and skipped, and the working rule's finding should still be returned!
        assert len(findings) == 1
        assert findings[0]["rule_id"] == "repeated_file_reads"
    finally:
        # Clean up the registered broken rule
        if "broken_rule" in plugin_registry.analysis_rules:
            del plugin_registry.analysis_rules["broken_rule"]

class BrokenExporter(Exporter):
    format_name = "broken"
    content_type = "text/plain"
    PLUGIN_API_VERSION = "1.0"
    
    async def export(self, session_data):
        # Raise immediately on first yield
        raise ValueError("Simulated exporter failure")
        yield b""

def test_broken_exporter_returns_500(test_db):
    from fastapi.testclient import TestClient
    from main import app
    from db import get_repository
    from db.sqlite_backend import SqliteBackend
    import sqlite3
    
    def override_get_repository():
        conn = sqlite3.connect(test_db, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield SqliteBackend(conn)
        finally:
            conn.close()
            
    app.dependency_overrides[get_repository] = override_get_repository
    
    # Register the broken exporter
    broken = BrokenExporter()
    plugin_registry.exporters["broken"] = broken
    
    client = TestClient(app, raise_server_exceptions=False)
    try:
        res = client.get("/sessions/session-1/export?format=broken")
        assert res.status_code == 500
        data = res.json()
        assert data["error"] == "InternalServerError"
    finally:
        if "broken" in plugin_registry.exporters:
            del plugin_registry.exporters["broken"]
        app.dependency_overrides.clear()

