use wiremock::{MockServer, Mock, ResponseTemplate};
use wiremock::matchers::{method, path, query_param, header};
use agentxray::config::Config;
use agentxray::api_client::ApiClient;
use agentxray::api_client::types::*;

#[tokio::test]
async fn test_api_client_health_check() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: Some("test-token".to_string()),
    };

    let health_response = HealthCheckResponse {
        status: "ok".to_string(),
        db_connected: true,
    };

    Mock::given(method("GET"))
        .and(path("/health"))
        .and(header("authorization", "Bearer test-token"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&health_response))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.health_check().await.unwrap();
    assert_eq!(result.status, "ok");
    assert!(result.db_connected);
}

#[tokio::test]
async fn test_api_client_system_info() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let info_response = SystemInfoResponse {
        storage_backend: "sqlite".to_string(),
        version: "1.0.0".to_string(),
    };

    Mock::given(method("GET"))
        .and(path("/system/info"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&info_response))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.system_info().await.unwrap();
    assert_eq!(result.storage_backend, "sqlite");
    assert_eq!(result.version, "1.0.0");
}

#[tokio::test]
async fn test_api_client_get_session_summary() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let detail = SessionDetail {
        session_id: "sess-1".to_string(),
        total_tokens: 1000,
        total_tokens_wasted: 200,
        wasted_context_pct: 20.0,
        top_wasted_files: vec![
            WastedFileSummary {
                file_path: "src/main.py".to_string(),
                tokens_cost: 200,
                relevance_score: 0.1,
            }
        ],
        estimated_cost_usd: 0.05,
        cost_by_provider: vec![
            ProviderCostBreakdown {
                provider: "openai".to_string(),
                model: Some("gpt-4".to_string()),
                tokens_in: 800,
                tokens_out: 200,
                reasoning_tokens: 0,
                cost_usd: 0.05,
            }
        ],
    };

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/summary"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&detail))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.get_session_summary("sess-1").await.unwrap();
    assert_eq!(result.session_id, "sess-1");
    assert_eq!(result.total_tokens, 1000);
}

#[tokio::test]
async fn test_api_client_get_session_files() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let files = vec![
        FileRelevanceOut {
            file_path: "src/main.py".to_string(),
            tokens_cost: 500,
            symbol_overlap_score: 0.8,
            embedding_similarity_score: 0.7,
            relevance_score: 0.75,
            is_wasted: false,
        }
    ];

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/files"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&files))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.get_session_files("sess-1").await.unwrap();
    assert_eq!(result.len(), 1);
    assert_eq!(result[0].file_path, "src/main.py");
}

#[tokio::test]
async fn test_api_client_get_session_replay() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let events = ReplayResponse {
        events: vec![
            ReplayEventOut {
                id: "evt-1".to_string(),
                session_id: "sess-1".to_string(),
                parent_id: None,
                r#type: "PromptStarted".to_string(),
                timestamp: 1234567,
                duration_ms: None,
                tokens_in: Some(500),
                tokens_out: None,
                metadata: serde_json::json!({}),
                cumulative_tokens_in: 500,
                cumulative_tokens_out: 0,
                cumulative_wasted_pct: 0.0,
            }
        ],
        next_cursor: Some("cursor-abc".to_string()),
    };

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/replay"))
        .and(query_param("limit", "10"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&events))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.get_session_replay("sess-1", None, 10).await.unwrap();
    assert_eq!(result.events.len(), 1);
    assert_eq!(result.next_cursor.as_deref(), Some("cursor-abc"));
}

#[tokio::test]
async fn test_api_client_get_waste_findings() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let findings = vec![
        WasteFinding {
            id: "find-1".to_string(),
            session_id: "sess-1".to_string(),
            rule_id: "test-rule".to_string(),
            severity: "high".to_string(),
            title: "Test waste".to_string(),
            description: "Test description".to_string(),
            related_event_ids: None,
            estimated_wasted_tokens: 500,
            suggestion: "Test suggestion".to_string(),
        }
    ];

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/waste-findings"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&findings))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.get_waste_findings("sess-1").await.unwrap();
    assert_eq!(result.len(), 1);
    assert_eq!(result[0].severity, "high");
}

#[tokio::test]
async fn test_api_client_run_optimization() {
    let mock_server = MockServer::start().await;
    let config = Config {
        api_base_url: mock_server.uri(),
        ingest_token: None,
    };

    let plan = OptimizationPlan {
        id: Some("plan-1".to_string()),
        session_id: "sess-1".to_string(),
        token_budget: 1000,
        compress_with_llm: false,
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

    Mock::given(method("POST"))
        .and(path("/sessions/sess-1/optimize/analyze"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&plan))
        .mount(&mock_server)
        .await;

    let client = ApiClient::new(&config);
    let result = client.run_optimization("sess-1", 1000, false, false).await.unwrap();
    assert_eq!(result.id.as_deref(), Some("plan-1"));
    assert_eq!(result.estimated_token_savings, 500);
}
