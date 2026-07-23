import pytest
from unittest.mock import MagicMock
from plugins.registry import PluginRegistry, PluginError
from plugins.interfaces.provider import ProviderPlugin

class ValidTestProvider(ProviderPlugin):
    name = "test_prov"
    supported_models = ["model1"]
    def normalize_event(self, raw_response):
        pass
    def estimate_cost(self, model, tokens_in, tokens_out, reasoning_tokens, db_conn=None, timestamp=0):
        pass

def test_plugin_version_incompatible():
    class IncompatibleProvider(ValidTestProvider):
        PLUGIN_API_VERSION = "2.0" # Not 1.0
        
    registry = PluginRegistry()
    mock_ep = MagicMock()
    mock_ep.name = "incompatible_prov"
    mock_ep.load.return_value = IncompatibleProvider
    
    with pytest.raises(PluginError) as exc_info:
        registry.load_entry_point(mock_ep, "providers")
        
    assert "incompatible API version '2.0'" in str(exc_info.value)
    assert "incompatible_prov" in str(exc_info.value)

def test_plugin_version_missing():
    class NoVersionProvider(ProviderPlugin):
        PLUGIN_API_VERSION = None
        name = "test_no_ver"
        supported_models = ["model1"]
        def normalize_event(self, raw_response):
            pass
        def estimate_cost(self, model, tokens_in, tokens_out, reasoning_tokens, db_conn=None, timestamp=0):
            pass
        
    registry = PluginRegistry()
    mock_ep = MagicMock()
    mock_ep.name = "no_version_prov"
    mock_ep.load.return_value = NoVersionProvider


    
    with pytest.raises(PluginError) as exc_info:
        registry.load_entry_point(mock_ep, "providers")
        
    assert "does not declare PLUGIN_API_VERSION" in str(exc_info.value)
    assert "no_version_prov" in str(exc_info.value)
