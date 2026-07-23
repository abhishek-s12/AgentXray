import importlib.metadata
import importlib
import logging
from typing import Dict, Any, Type
from plugins.interfaces.provider import ProviderPlugin
from plugins.interfaces.analysis_rule import WasteDetectorRule
from plugins.interfaces.exporter import Exporter
from plugins.interfaces.visualization import VisualizationPlugin
from db.base import StorageBackend

logger = logging.getLogger("agentxray.plugins")

ABC_MAP = {
    "providers": ProviderPlugin,
    "analysis_rules": WasteDetectorRule,
    "storage_backends": StorageBackend,
    "exporters": Exporter,
    "visualizations": VisualizationPlugin
}

SUPPORTED_API_VERSIONS = {"1.0"}

class PluginError(Exception):
    """Base exception for plugin registration/loading issues."""
    pass

class PluginRegistry:
    def __init__(self):
        self.providers: Dict[str, Any] = {}
        self.analysis_rules: Dict[str, Any] = {}
        self.storage_backends: Dict[str, Type[StorageBackend]] = {}
        self.exporters: Dict[str, Any] = {}
        self.visualizations: Dict[str, Any] = {}

    def load_all(self):
        """Loads all plugins from the five entry point groups."""
        categories = {
            "agentxray.providers": "providers",
            "agentxray.analysis_rules": "analysis_rules",
            "agentxray.storage_backends": "storage_backends",
            "agentxray.exporters": "exporters",
            "agentxray.visualizations": "visualizations"
        }
        for group, category in categories.items():
            self.load_group(group, category)

    def load_group(self, group_name: str, category: str):
        """Loads a specific entry point group."""
        try:
            entry_points = importlib.metadata.entry_points(group=group_name)
        except Exception as e:
            logger.error(f"Failed to load entry points for group {group_name}: {e}")
            return

        for ep in entry_points:
            try:
                self.load_entry_point(ep, category)
            except Exception as e:
                logger.error(f"Failed to load plugin '{ep.name}' in category '{category}': {e}")
                # Fail startup loudly only for critical active storage backend (handled in db factory or main startup)
                from config import settings
                if category == "storage_backends" and ep.name == settings.storage_backend:
                    raise RuntimeError(f"Critical storage backend plugin '{ep.name}' failed to load: {e}") from e

    def load_entry_point(self, ep: importlib.metadata.EntryPoint, category: str) -> Any:
        """Loads and validates a single entry point."""
        plugin_item = ep.load()
        
        # Determine API version
        plugin_api_version = getattr(plugin_item, "PLUGIN_API_VERSION", None)
        if plugin_api_version is None:
            # Check module level
            try:
                module_name = ep.value.split(":")[0]
                module = importlib.import_module(module_name)
                plugin_api_version = getattr(module, "PLUGIN_API_VERSION", None)
            except Exception:
                pass

        if plugin_api_version is None:
            raise PluginError(f"Plugin '{ep.name}' does not declare PLUGIN_API_VERSION.")

        if str(plugin_api_version) not in SUPPORTED_API_VERSIONS:
            raise PluginError(
                f"Plugin '{ep.name}' has incompatible API version '{plugin_api_version}'. "
                f"Supported versions: {SUPPORTED_API_VERSIONS}"
            )

        # Validate interface
        expected_abc = ABC_MAP[category]
        if isinstance(plugin_item, type):
            if not issubclass(plugin_item, expected_abc):
                raise PluginError(
                    f"Plugin '{ep.name}' class '{plugin_item.__name__}' does not inherit from '{expected_abc.__name__}'."
                )
            # Check if there are abstract methods not implemented
            if getattr(plugin_item, "__abstractmethods__", None):
                missing = sorted(list(plugin_item.__abstractmethods__))
                raise PluginError(
                    f"Plugin '{ep.name}' is missing implementation of abstract methods: {', '.join(missing)}"
                )
        else:
            if not isinstance(plugin_item, expected_abc):
                raise PluginError(
                    f"Plugin '{ep.name}' instance does not inherit from '{expected_abc.__name__}'."
                )

        # Register plugin (storage backends are registered as classes, others as instances)
        if category == "storage_backends":
            self.storage_backends[ep.name] = plugin_item
        else:
            if isinstance(plugin_item, type):
                instance = plugin_item()
            else:
                instance = plugin_item
            getattr(self, category)[ep.name] = instance

        logger.info(
            f"Successfully loaded plugin: {ep.name} (version: {plugin_api_version}, category: {category})"
        )
        return plugin_item

# Global plugin registry instance
plugin_registry = PluginRegistry()
plugin_registry.load_all()
