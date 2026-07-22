import pytest
from fastapi.testclient import TestClient

def test_optimize_nonexistent_session(client: TestClient):
    response = client.post("/sessions/nonexistent/optimize/analyze", json={"token_budget": 5000})
    assert response.status_code == 404
    assert response.json()["error"] == "SessionNotFound"

def test_optimize_invalid_budget(client: TestClient):
    response = client.post("/sessions/session-1/optimize/analyze", json={"token_budget": 0})
    # FastAPI automatic validator checks gt=0, so it will return 422 or 400
    assert response.status_code in (400, 422)

def test_optimize_llm_two_step_confirmation(client: TestClient):
    # session-1 has main.py (2000 tokens) and utils.py (8000 tokens)
    # With budget = 5000:
    # main.py is include (2000). Remaining = 3000.
    # utils.py relevance is 0.03 (< 0.2), no dependency edge, so it is exclude.
    # There are no compress candidates, so dry run cost is 0.
    response = client.post(
        "/sessions/session-1/optimize/analyze",
        json={"token_budget": 5000, "compress_with_llm": True, "confirm": False}
    )
    assert response.status_code == 200
    data = response.json()
    assert data["dry_run"] is True
    assert data["estimated_api_cost_usd"] == 0.0
    assert "Send confirm=true" in data["message"]

def test_run_optimize_and_retrieve_and_export(client: TestClient):
    # 1. Run optimization analysis
    response = client.post(
        "/sessions/session-1/optimize/analyze",
        json={"token_budget": 3000, "compress_with_llm": False}
    )
    assert response.status_code == 200
    plan = response.json()
    assert "id" in plan
    plan_id = plan["id"]
    assert plan["session_id"] == "session-1"
    assert plan["token_budget"] == 3000
    assert plan["estimated_token_savings"] == 8000  # utils.py (8000) was excluded, main (2000) was included.
    
    # 2. List optimization plans
    list_resp = client.get("/sessions/session-1/optimize/plans")
    assert list_resp.status_code == 200
    plans_list = list_resp.json()
    assert len(plans_list) >= 1
    assert plans_list[0]["id"] == plan_id
    assert plans_list[0]["token_budget"] == 3000
    assert plans_list[0]["estimated_token_savings"] == 8000

    # 3. Retrieve plan details
    detail_resp = client.get(f"/optimize/plans/{plan_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["id"] == plan_id
    assert detail["session_id"] == "session-1"
    assert "included" in detail

    # 4. Export plan
    export_resp = client.post(f"/optimize/plans/{plan_id}/export?format=json")
    assert export_resp.status_code == 200
    assert export_resp.headers["Content-Disposition"] == f'attachment; filename="optimization-plan-{plan_id}.json"'
    export_data = export_resp.json()
    assert export_data["id"] == plan_id
    assert export_data["session_id"] == "session-1"
