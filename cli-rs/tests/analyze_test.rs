use wiremock::{MockServer, Mock, ResponseTemplate};
use wiremock::matchers::{method, path};
use assert_cmd::Command;
use predicates::prelude::*;
use agentxray::api_client::types::WasteFinding;

#[tokio::test]
async fn test_analyze_command_high_severity_exits_1() {
    let mock_server = MockServer::start().await;

    let findings = vec![
        WasteFinding {
            id: "find-1".to_string(),
            session_id: "sess-high".to_string(),
            rule_id: "duplicate_reads".to_string(),
            severity: "high".to_string(),
            title: "Duplicate File Reads".to_string(),
            description: "File read multiple times without edits.".to_string(),
            related_event_ids: None,
            estimated_wasted_tokens: 1500,
            suggestion: "Cache this file".to_string(),
        }
    ];

    Mock::given(method("GET"))
        .and(path("/sessions/sess-high/waste-findings"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&findings))
        .mount(&mock_server)
        .await;

    // Run the compiled binary using assert_cmd
    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token") // to bypass config checking if config file doesn't exist
        .arg("analyze")
        .arg("sess-high")
        .assert();

    // Verify it exited with 1 and printed the high severity warning
    assert
        .failure()
        .code(1)
        .stdout(predicate::str::contains("Duplicate File Reads"))
        .stdout(predicate::str::contains("wasted tokens: 1500"));
}

#[tokio::test]
async fn test_analyze_command_low_severity_exits_0() {
    let mock_server = MockServer::start().await;

    let findings = vec![
        WasteFinding {
            id: "find-2".to_string(),
            session_id: "sess-low".to_string(),
            rule_id: "short_delay".to_string(),
            severity: "low".to_string(),
            title: "Unused context".to_string(),
            description: "Some file was not read.".to_string(),
            related_event_ids: None,
            estimated_wasted_tokens: 100,
            suggestion: "Do nothing".to_string(),
        }
    ];

    Mock::given(method("GET"))
        .and(path("/sessions/sess-low/waste-findings"))
        .respond_with(ResponseTemplate::new(200).set_body_json(&findings))
        .mount(&mock_server)
        .await;

    let mut cmd = Command::cargo_bin("agentxray").unwrap();
    let assert = cmd
        .env("AGENTXRAY_API_URL", mock_server.uri())
        .env("AGENTXRAY_TOKEN", "mock-token")
        .arg("analyze")
        .arg("sess-low")
        .assert();

    // Verify it exited with 0
    assert
        .success()
        .code(0)
        .stdout(predicate::str::contains("LOW SEVERITY FINDINGS"));
}
