from typing import Generator
from config import settings
from db.base import StorageBackend

_global_postgres_backend = None

def get_global_postgres_backend() -> StorageBackend:
    """Returns the singleton PostgresBackend instance."""
    global _global_postgres_backend
    if _global_postgres_backend is None:
        from plugins.registry import plugin_registry
        backend_class = plugin_registry.storage_backends.get("postgres")
        if not backend_class:
            raise RuntimeError("Postgres storage backend plugin not found in registry")
        _global_postgres_backend = backend_class(settings.database_url or "")
    return _global_postgres_backend

def close_storage_backend() -> None:
    """Closes the global database backend connections."""
    global _global_postgres_backend
    if _global_postgres_backend is not None:
        _global_postgres_backend.close()
        _global_postgres_backend = None

def get_repository() -> Generator[StorageBackend, None, None]:
    """
    FastAPI dependency yielding the configured StorageBackend implementation from PluginRegistry.
    """
    from plugins.registry import plugin_registry
    backend_name = settings.storage_backend
    backend_class = plugin_registry.storage_backends.get(backend_name)
    if not backend_class:
        raise RuntimeError(f"Storage backend plugin '{backend_name}' not found in registry")

    if backend_name == "postgres":
        yield get_global_postgres_backend()
    elif backend_name == "sqlite":
        from db.sqlite_backend import get_db_connection
        conn = get_db_connection()
        try:
            yield backend_class(conn)
        finally:
            conn.close()
    else:
        yield backend_class(settings.database_url or "")

