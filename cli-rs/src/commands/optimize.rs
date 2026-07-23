use crate::api_client::ApiClient;
use crate::formatting::tables::print_optimization_plan_table;
use anyhow::Result;
use std::fs;

pub async fn run(
    client: &ApiClient,
    session_id: &str,
    token_budget: i64,
    compress_with_llm: bool,
    export_path: Option<String>,
) -> Result<()> {
    // 1. Initial optimization call (with confirm=false)
    let mut plan = client.run_optimization(session_id, token_budget, compress_with_llm, false).await?;

    // 2. Check if a dry_run warning is triggered (requires API spend confirmation)
    if plan.dry_run.unwrap_or(false) {
        println!("WARNING: {}", plan.message.as_deref().unwrap_or("This operation will call the Anthropic API and cost money."));
        println!("Estimated API cost: ${:.6} USD", plan.estimated_api_cost_usd.unwrap_or(0.0));

        let confirmation: String = if console::user_attended() {
            dialoguer::Input::new()
                .with_prompt("Type 'yes' to confirm and proceed")
                .interact_text()?
        } else {
            let mut input = String::new();
            std::io::stdin().read_line(&mut input)?;
            input
        };

        if confirmation.trim() != "yes" {
            println!("Abort: Confirmation was not exactly 'yes'.");
            return Ok(());
        }

        // Proceed to execute the actual optimization with confirm=true
        println!("Proceeding with optimization...");
        plan = client.run_optimization(session_id, token_budget, compress_with_llm, true).await?;
    }

    // 3. Print the optimization plan details
    print_optimization_plan_table(&plan);

    // 4. Export plan to file if export option is specified
    if let Some(ref path) = export_path {
        if let Some(ref plan_id) = plan.id {
            println!("Exporting optimization plan to {}...", path);
            let exported_data = client.export_optimization_plan(plan_id).await?;
            fs::write(path, exported_data)?;
            println!("Export complete.");
        } else {
            println!("Could not export plan: No plan ID returned from server.");
        }
    }

    Ok(())
}
