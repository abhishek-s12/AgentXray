import os
import sys
import sqlite3
import argparse
import time

def main():
    parser = argparse.ArgumentParser(description="Upsert a pricing row into provider_pricing table.")
    parser.add_argument("--provider", required=True, help="Provider name (e.g. anthropic, openai, gemini)")
    parser.add_argument("--model", required=True, help="Model name (e.g. gpt-5, default)")
    parser.add_argument("--input", type=float, required=True, help="Input price per million tokens")
    parser.add_argument("--output", type=float, required=True, help="Output price per million tokens")
    parser.add_argument("--reasoning", type=float, default=None, help="Reasoning price per million tokens (optional)")
    parser.add_argument("--effective-from", type=int, default=None, help="Unix ms timestamp. Defaults to current time.")
    parser.add_argument("--db-path", default=None, help="Path to SQLite database")

    args = parser.parse_args()

    db_path = args.db_path or os.getenv("DB_PATH", ".agentxray/session.db")
    
    effective_from = args.effective_from
    if effective_from is None:
        effective_from = int(time.time() * 1000)

    print(f"Connecting to database at: {db_path}")
    conn = sqlite3.connect(db_path)
    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            INSERT INTO provider_pricing (provider, model, input_price_per_million, output_price_per_million, reasoning_price_per_million, effective_from)
            VALUES (?, ?, ?, ?, ?, ?)
            ON CONFLICT(provider, model, effective_from) DO UPDATE SET
                input_price_per_million = excluded.input_price_per_million,
                output_price_per_million = excluded.output_price_per_million,
                reasoning_price_per_million = excluded.reasoning_price_per_million;
            """,
            (args.provider, args.model, args.input, args.output, args.reasoning, effective_from)
        )
        conn.commit()
        print(f"Successfully upserted pricing for {args.provider}/{args.model} effective from {effective_from}")
    except Exception as e:
        print(f"Error: {e}")
        sys.exit(1)
    finally:
        conn.close()

if __name__ == "__main__":
    main()
