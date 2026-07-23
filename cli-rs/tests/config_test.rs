use agentxray::config::Config;

#[test]
fn test_config_env_overrides() {
    std::env::set_var("AGENTXRAY_API_URL", "http://env-override:8000");
    std::env::set_var("AGENTXRAY_TOKEN", "env-token");

    let loaded = Config::load().unwrap();
    assert_eq!(loaded.api_base_url, "http://env-override:8000");
    assert_eq!(loaded.ingest_token.as_deref(), Some("env-token"));

    std::env::remove_var("AGENTXRAY_API_URL");
    std::env::remove_var("AGENTXRAY_TOKEN");
}
