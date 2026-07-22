from typing import Generator
from config import settings
from db.base import StorageBackend

_global_postgres_backend = None

def get_global_postgres_backend() -> StorageBackend:
    """Returns the singleton PostgresBackend instance."""
    global _global_postgres_backend
    if _global_postgres_backend is None:
        from db.postgres_backend import PostgresBackend
        _global_postgres_backend = PostgresBackend(settings.database_url or "")
    return _global_postgres_backend

def close_storage_backend() -> None:
    """Closes the global database backend connections."""
    global _global_postgres_backend
    if _global_postgres_backend is not None:
        _global_postgres_backend.close()
        _global_postgres_backend = None

def get_repository() -> Generator[StorageBackend, None, None]:
    """
    FastAPI dependency yielding the configured StorageBackend implementation.
    Yields request-scoped SqliteBackend to avoid cross-thread SQLite sharing issues,
    or the singleton PostgresBackend utilizing a thread-safe connection pool.
    """
    if settings.storage_backend == "postgres":
        yield get_global_postgres_backend()
    else:
        from db.sqlite_backend import SqliteBackend, get_db_connection
        conn = get_db_connection()
        try:
            yield SqliteBackend(conn)
        finally:
            conn.close()
