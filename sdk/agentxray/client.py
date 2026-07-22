import httpx
from typing import List, Dict, Any

class AgentXrayClient:
    def __init__(self, base_url: str = "http://localhost:8000", token: str = "local-dev-token"):
        self.base_url = base_url.rstrip("/")
        self.token = token

    def ingest_events(self, events: List[Dict[str, Any]]) -> Dict[str, Any]:
        url = f"{self.base_url}/ingest/events"
        headers = {"Authorization": f"Bearer {self.token}"}
        response = httpx.post(url, json={"events": events}, headers=headers)
        response.raise_for_status()
        return response.json()
