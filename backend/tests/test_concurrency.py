import concurrent.futures

def test_concurrent_writes(client):
    """
    Simulates concurrent client write operations to verify that SQLite Write-Ahead Logging (WAL)
    and busy_timeout enable multiple concurrent writer threads without lock failures.
    """
    headers = {"Authorization": "Bearer local-dev-token"}
    
    def write_event(i):
        payload = {
            "events": [
                {
                    "id": f"evt-conc-{i}",
                    "session_id": "session-concurrency",
                    "type": "PromptStarted",
                    "timestamp": 1710000000000 + i
                }
            ]
        }
        # In FastAPI's TestClient, this will invoke the endpoint routing within a thread pool
        # and test database concurrency control directly.
        response = client.post("/ingest/events", json=payload, headers=headers)
        return response.status_code

    # Run 20 write operations concurrently across 5 worker threads
    with concurrent.futures.ThreadPoolExecutor(max_workers=5) as executor:
        results = list(executor.map(write_event, range(20)))

    # Assert that every concurrent request succeeded with a 200 OK status
    for status_code in results:
        assert status_code == 200
