import time
import json
import urllib.request
import uuid

# Configuration matching defaults
API_URL = "http://localhost:8000"
TOKEN = "local-dev-token"

def post_payload(url_path, data):
    url = f"{API_URL}{url_path}"
    headers = {
        "Authorization": f"Bearer {TOKEN}",
        "Content-Type": "application/json"
    }
    req = urllib.request.Request(
        url,
        data=json.dumps(data).encode("utf-8"),
        headers=headers,
        method="POST"
    )
    try:
        with urllib.request.urlopen(req) as response:
            res_body = response.read().decode("utf-8")
            print(f"Posted to {url_path} -> HTTP {response.status}: {res_body}")
    except urllib.error.HTTPError as e:
        print(f"Error posting to {url_path} -> HTTP {e.code}: {e.read().decode('utf-8')}")
    except Exception as e:
        print(f"Error connecting to server: {e}")

def post_events(events):
    post_payload("/ingest/events", {"events": events})

def post_file_relevance(rows):
    post_payload("/ingest/file-relevance", {"rows": rows})

def end_session(session_id, ended_at):
    post_payload("/ingest/session-end", {
        "session_id": session_id,
        "ended_at": ended_at
    })

def main():
    session_id = f"demo-live-session-{uuid.uuid4().hex[:6]}"
    print(f"=== Starting Mock Streaming Session: {session_id} ===")
    print("1. Open the dashboard at http://localhost:5173/")
    print("2. The script will wait 5 seconds, start the session, and then you can click the live session from the table to view the trace stream.")
    print("Waiting 5 seconds for you to open the page...")
    time.sleep(5)

    # 1. Start Prompt
    prompt_event_id = str(uuid.uuid4())
    print("\n--- Phase 1: User Prompt ---")
    post_events([
        {
            "id": prompt_event_id,
            "session_id": session_id,
            "parent_id": None,
            "type": "PromptStarted",
            "timestamp": int(time.time() * 1000),
            "tokens_in": 1500,
            "provider": "openai",
            "model": "gpt-4o",
            "metadata": {"prompt": "Implement user login endpoints and clean up unused files in src/utils."}
        }
    ])
    time.sleep(2)

    # 2. FileRead: auth.py
    read_event_1 = str(uuid.uuid4())
    print("\n--- Phase 2: Agent reads src/auth.py ---")
    post_events([
        {
            "id": read_event_1,
            "session_id": session_id,
            "parent_id": prompt_event_id,
            "type": "FileRead",
            "timestamp": int(time.time() * 1000),
            "metadata": {"file_path": "src/auth.py"}
        }
    ])
    time.sleep(1.5)

    # Send Relevance score for auth.py (High relevance)
    post_file_relevance([
        {
            "id": str(uuid.uuid4()),
            "session_id": session_id,
            "event_id": read_event_1,
            "file_path": "src/auth.py",
            "tokens_cost": 3000,
            "symbol_overlap_score": 0.8,
            "embedding_similarity_score": 0.7,
            "relevance_score": 0.77,
            "is_wasted": False
        }
    ])
    time.sleep(2)

    # 3. FileRead: legacy_helper.py (Unused file read)
    read_event_2 = str(uuid.uuid4())
    print("\n--- Phase 3: Agent reads src/legacy_helper.py (Wasted context) ---")
    post_events([
        {
            "id": read_event_2,
            "session_id": session_id,
            "parent_id": prompt_event_id,
            "type": "FileRead",
            "timestamp": int(time.time() * 1000),
            "metadata": {"file_path": "src/legacy_helper.py"}
        }
    ])
    time.sleep(1.5)

    # Send relevance score for legacy_helper.py (Wasted context)
    post_file_relevance([
        {
            "id": str(uuid.uuid4()),
            "session_id": session_id,
            "event_id": read_event_2,
            "file_path": "src/legacy_helper.py",
            "tokens_cost": 15000,
            "symbol_overlap_score": 0.0,
            "embedding_similarity_score": 0.1,
            "relevance_score": 0.03,
            "is_wasted": True
        }
    ])
    time.sleep(2)

    # 4. Tool Execution (Running unit tests)
    tool_event_id = str(uuid.uuid4())
    print("\n--- Phase 4: Running Tool (Unit tests) ---")
    post_events([
        {
            "id": tool_event_id,
            "session_id": session_id,
            "parent_id": prompt_event_id,
            "type": "ToolStarted",
            "timestamp": int(time.time() * 1000),
            "metadata": {"tool_name": "pytest"}
        }
    ])
    time.sleep(2)

    post_events([
        {
            "id": str(uuid.uuid4()),
            "session_id": session_id,
            "parent_id": tool_event_id,
            "type": "ToolFinished",
            "timestamp": int(time.time() * 1000),
            "duration_ms": 1800,
            "metadata": {"output": "tests passed successfully."}
        }
    ])
    time.sleep(2)

    # 5. Response finished
    print("\n--- Phase 5: Generating Response ---")
    post_events([
        {
            "id": str(uuid.uuid4()),
            "session_id": session_id,
            "parent_id": prompt_event_id,
            "type": "ResponseFinished",
            "timestamp": int(time.time() * 1000),
            "duration_ms": 3200,
            "tokens_in": 1200,
            "tokens_out": 450,
            "provider": "anthropic",
            "model": "claude-3-5-sonnet",
            "reasoning_tokens": 150,
            "metadata": {"response": "Login endpoints successfully added and validated."}
        }
    ])
    time.sleep(1.5)

    # 6. End session
    print("\n--- Phase 6: Session Ended ---")
    end_session(session_id, int(time.time() * 1000))
    print("\n=== Streaming Complete ===")

if __name__ == "__main__":
    main()
