use wiremock::{MockServer, Mock, ResponseTemplate};
use wiremock::matchers::{method, path, body_json};
use assert_cmd::Command;
use predicates::prelude::*;
use agentxray::api_client::types::OptimizationPlan;

#[tokio::test]
async fn test_optimize_command_typed_confirmation_flow() {
    let mock_server = MockServer::start().await;

    // Dry run response
    let dry_run_plan = OptimizationPlan {
        id: None,
        session_id: "sess-opt".to_string(),
        token_budget: 1000,
        compress_with_llm: true,
        intent: None,
        dependency_graph: None,
        ranked_files: None,
        included: vec![],
        compressed: vec![],
        excluded: vec![],
        estimated_token_savings: 0,
        estimated_cost_savings_usd: 0.0,
        created_at: None,
        dry_run: Some(true),
        estimated_api_cost_usd: Some(0.05),
        message: Some("This operation will call the Anthropic API and cost money. Send confirm=true to proceed.".to_string()),
    };

    // Confirmed plan response
    let confirmed_plan = OptimizationPlan {
        id: Some("plan-123".to_string()),
        session_id: "sess-opt".to_string(),
        token_budget: 1000,
        compress_with_llm: true,
        intent: None,
        dependency_graph: None,
        ranked_files: None,
        included: vec![],
        compressed: vec![],
        excluded: vec![],
        estimated_token_savings: 500,
        estimated_cost_savings_usd: 0.015,
        created_at: Some(123456789),
        dry_run: None,
        estimated_api_cost_usd: None,
        message: None,
    };

    // Mock initial POST with confirm=false
    Mock::given(method("POST"))
        .and(path("/sessions/sess-opt/optimize/analyze"))
        .and(body_json(serde_json::json!({
            "token_budget": 1000,
            "compress_with_llm": true,
            "confirm": false
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(&dry_run_plan))
        .mount(&mock_server)
        .await;

    // Mock confirmed POST with confirm=true
    Mock::given(method("POST"))
        .and(path("/sessions/sess-opt/optimize/analyze"))
        .and(body_json(serde_json::json!({
            "token_budget": 1000,
            "compress_with_llm": true,
            "confirm": true
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(&confirmed_plan))
        .mount(&mock_server)
        .await;

    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("optimize")
        .arg("sess-opt")
        .arg("--budget")
        .arg("1000")
        .arg("--compress-with-llm")
        .write_stdin("yes\n") // simulate typing "yes"
        .assert();

    assert
        .success()
        .code(0)
        .stdout(predicate::str::contains("WARNING: This operation will call the Anthropic API"))
        .stdout(predicate::str::contains("Proceeding with optimization"))
        .stdout(predicate::str::contains("OPTIMIZATION PLAN"))
        .stdout(predicate::str::contains("Estimated Cost Savings: $0.015000 USD"));
}

#[tokio::test]
async fn test_optimize_command_rejected_confirmation() {
    let mock_server = MockServer::start().await;

    let dry_run_plan = OptimizationPlan {
        id: None,
        session_id: "sess-opt".to_string(),
        token_budget: 1000,
        compress_with_llm: true,
        intent: None,
        dependency_graph: None,
        ranked_files: None,
        included: vec![],
        compressed: vec![],
        excluded: vec![],
        estimated_token_savings: 0,
        estimated_cost_savings_usd: 0.0,
        created_at: None,
        dry_run: Some(true),
        estimated_api_cost_usd: Some(0.05),
        message: Some("This operation will call the Anthropic API and cost money. Send confirm=true to proceed.".to_string()),
    };

    Mock::given(method("POST"))
        .and(path("/sessions/sess-opt/optimize/analyze"))
        .and(body_json(serde_json::json!({
            "token_budget": 1000,
            "compress_with_llm": true,
            "confirm": false
        })))
        .respond_with(ResponseTemplate::new(200).set_body_json(&dry_run_plan))
        .mount(&mock_server)
        .await;

    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("optimize")
        .arg("sess-opt")
        .arg("--budget")
        .arg("1000")
        .arg("--compress-with-llm")
        .write_stdin("no\n") // reject confirmation
        .assert();

    assert
        .success()
        .code(0)
        .stdout(predicate::str::contains("Abort: Confirmation was not exactly 'yes'"));
}
