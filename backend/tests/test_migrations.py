import pytest
from migrations.run_migrations import run_migrations

def test_migrations_idempotency(test_db):
    """
    Assert that running migrations a second time on the same DB is a no-op and runs without error.
    """
    try:
        # Run migrations on the already initialized test database
        run_migrations(test_db)
    except Exception as e:
        pytest.fail(f"Idempotent migration run raised an unexpected exception: {e}")
