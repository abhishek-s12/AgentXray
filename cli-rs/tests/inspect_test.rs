use wiremock::{MockServer, Mock, ResponseTemplate};
use wiremock::matchers::{method, path};
use assert_cmd::Command;
use predicates::prelude::*;
use agentxray::api_client::types::{SessionDetail, FileRelevanceOut};

#[tokio::test]
async fn test_inspect_command_output() {
    let mock_server = MockServer::start().await;

    let detail = SessionDetail {
        session_id: "sess-1".to_string(),
        total_tokens: 1500,
        total_tokens_wasted: 300,
        wasted_context_pct: 20.0,
        top_wasted_files: vec![],
        estimated_cost_usd: 0.0045,
        cost_by_provider: vec![],
    };

    let files = vec![
        FileRelevanceOut {
            file_path: "src/main.py".to_string(),
            tokens_cost: 1500,
            symbol_overlap_score: 0.8,
            embedding_similarity_score: 0.7,
            relevance_score: 0.75,
            is_wasted: false,
        }
    ];

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/summary"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&detail))
        .mount(&mock_server)
        .await;

    Mock::given(method("GET"))
        .and(path("/sessions/sess-1/files"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&files))
        .mount(&mock_server)
        .await;

    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("inspect")
        .arg("sess-1")
        .assert();

    assert
        .success()
        .code(0)
        .stdout(predicate::str::contains("SESSION SUMMARY"))
        .stdout(predicate::str::contains("Total Tokens"))
        .stdout(predicate::str::contains("1500"))
        .stdout(predicate::str::contains("FILE RELEVANCE ANALYSIS"))
        .stdout(predicate::str::contains("src/main.py"));
}
