import os
import sqlite3
from datetime import datetime

def run_migrations(db_path: str = None):
    if db_path is None:
        # Default fallback, can also read from env if available
        db_path = os.getenv("DB_PATH", ".agentxray/session.db")
    
    # Ensure the directory for the database file exists
    db_dir = os.path.dirname(db_path)
    if db_dir and not os.path.exists(db_dir):
        os.makedirs(db_dir, exist_ok=True)
        print(f"Created database directory: {db_dir}")

    print(f"Connecting to database at: {db_path}")
    conn = sqlite3.connect(db_path)
    try:
        # Create migrations tracking table
        conn.execute("""
            CREATE TABLE IF NOT EXISTS _migrations (
                filename TEXT PRIMARY KEY,
                applied_at TEXT NOT NULL
            );
        """)
        conn.commit()

        # Find migration SQL files in the sqlite migrations directory
        migrations_dir = os.path.join(
            os.path.dirname(os.path.dirname(os.path.abspath(__file__))),
            "db",
            "migrations",
            "sqlite"
        )
        sql_files = sorted([
            f for f in os.listdir(migrations_dir)
            if f.endswith(".sql") and f[0].isdigit()
        ])

        for filename in sql_files:
            # Check if migration has already been applied
            cursor = conn.cursor()
            cursor.execute("SELECT 1 FROM _migrations WHERE filename = ?;", (filename,))
            exists = cursor.fetchone()
            
            if exists:
                print(f"Migration '{filename}' is already applied.")
                continue

            # Apply migration
            filepath = os.path.join(migrations_dir, filename)
            print(f"Applying migration: {filename}")
            with open(filepath, "r", encoding="utf-8") as f:
                sql_content = f.read()

            try:
                # Use executescript to run multiple SQL statements
                conn.executescript(sql_content)
                # Record migration
                conn.execute(
                    "INSERT INTO _migrations (filename, applied_at) VALUES (?, ?);",
                    (filename, datetime.utcnow().isoformat())
                )
                conn.commit()
                print(f"Migration '{filename}' successfully applied.")
            except Exception as e:
                conn.rollback()
                print(f"Error applying migration '{filename}': {e}")
                raise e
    finally:
        conn.close()

if __name__ == "__main__":
    run_migrations()
