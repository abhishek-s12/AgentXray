use crate::api_client::ApiClient;
use crate::formatting::badges::severity_badge;
use anyhow::Result;

pub async fn run(client: &ApiClient, session_id: &str) -> Result<()> {
    let findings = client.get_waste_findings(session_id).await?;

    if findings.is_empty() {
        println!("No waste findings identified for session '{}'. All systems optimal!", session_id);
        std::process::exit(0);
    }

    let mut high_findings = Vec::new();
    let mut medium_findings = Vec::new();
    let mut low_findings = Vec::new();

    for f in findings {
        match f.severity.to_lowercase().as_str() {
            "high" => high_findings.push(f),
            "medium" => medium_findings.push(f),
            _ => low_findings.push(f),
        }
    }

    let has_high = !high_findings.is_empty();

    fn print_group(title: &str, color: console::Color, list: &[crate::api_client::types::WasteFinding]) {
        if list.is_empty() {
            return;
        }
        println!("\n=== {} SEVERITY FINDINGS ===", console::style(title).fg(color).bold());
        for f in list {
            println!(
                "[{}] {} (estimated wasted tokens: {})",
                severity_badge(&f.severity),
                console::style(&f.title).bold(),
                f.estimated_wasted_tokens
            );
            println!("  Description: {}", f.description);
            println!("  Suggestion:  {}", console::style(&f.suggestion).cyan());
            println!();
        }
    }

    print_group("HIGH", console::Color::Red, &high_findings);
    print_group("MEDIUM", console::Color::Yellow, &medium_findings);
    print_group("LOW", console::Color::Cyan, &low_findings);

    if has_high {
        println!("{}", console::style("Wasted context detected with HIGH severity. Exiting with code 1.").red().bold());
        std::process::exit(1);
    } else {
        println!("{}", console::style("Analysis finished successfully. Exiting with code 0.").green());
        std::process::exit(0);
    }
}
