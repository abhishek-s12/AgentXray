use crate::api_client::ApiClient;
use crate::formatting::tables::print_comparison_table;
use anyhow::Result;

pub async fn run(client: &ApiClient, session_id_a: &str, session_id_b: &str) -> Result<()> {
    let comparison = client.compare_sessions(session_id_a, session_id_b).await?;
    print_comparison_table(&comparison);
    Ok(())
}
