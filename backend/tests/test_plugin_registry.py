import pytest
from unittest.mock import MagicMock
from plugins.registry import PluginRegistry, PluginError
from plugins.interfaces.provider import ProviderPlugin
from plugins.interfaces.analysis_rule import WasteDetectorRule

def test_load_malformed_plugin_missing_abc():
    class DummyNotABC:
        PLUGIN_API_VERSION = "1.0"
        
    registry = PluginRegistry()
    mock_ep = MagicMock()
    mock_ep.name = "bad_provider"
    mock_ep.load.return_value = DummyNotABC
    
    with pytest.raises(PluginError) as exc_info:
        registry.load_entry_point(mock_ep, "providers")
    
    assert "does not inherit from 'ProviderPlugin'" in str(exc_info.value)
    assert "bad_provider" in str(exc_info.value)

def test_load_malformed_plugin_missing_methods():
    class DummyMissingMethods(ProviderPlugin):
        PLUGIN_API_VERSION = "1.0"
        
    registry = PluginRegistry()
    mock_ep = MagicMock()
    mock_ep.name = "bad_provider_2"
    mock_ep.load.return_value = DummyMissingMethods
    
    with pytest.raises(PluginError) as exc_info:
        registry.load_entry_point(mock_ep, "providers")
        
    assert "missing implementation of abstract methods" in str(exc_info.value)
    assert "bad_provider_2" in str(exc_info.value)
    assert "normalize_event" in str(exc_info.value)
    assert "estimate_cost" in str(exc_info.value)

def test_load_malformed_rule_missing_methods():
    class DummyMissingRule(WasteDetectorRule):
        PLUGIN_API_VERSION = "1.0"
        
    registry = PluginRegistry()
    mock_ep = MagicMock()
    mock_ep.name = "bad_rule"
    mock_ep.load.return_value = DummyMissingRule
    
    with pytest.raises(PluginError) as exc_info:
        registry.load_entry_point(mock_ep, "analysis_rules")
        
    assert "missing implementation of abstract methods" in str(exc_info.value)
    assert "bad_rule" in str(exc_info.value)
    assert "evaluate" in str(exc_info.value)
