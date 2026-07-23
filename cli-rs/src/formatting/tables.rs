use comfy_table::Table;
use comfy_table::presets::UTF8_FULL;
use comfy_table::modifiers::UTF8_ROUND_CORNERS;
use crate::api_client::types::{FileRelevanceOut, SessionDetail, ComparisonResponse, OptimizationPlan, AllocatedFile};
use crate::formatting::badges::{wasted_pct_style, relevance_badge, status_badge};

pub fn print_session_summary_block(detail: &SessionDetail, provider: &str) {
    let mut table = Table::new();
    table
        .load_preset(UTF8_FULL)
        .apply_modifier(UTF8_ROUND_CORNERS)
        .set_header(vec!["Metric", "Value"]);

    table.add_row(vec!["Session ID", &detail.session_id]);
    table.add_row(vec!["Provider", provider]);
    table.add_row(vec!["Total Tokens", &detail.total_tokens.to_string()]);
    table.add_row(vec!["Wasted Tokens", &detail.total_tokens_wasted.to_string()]);
    table.add_row(vec![
        "Wasted Context %",
        &wasted_pct_style(detail.wasted_context_pct).to_string(),
    ]);
    table.add_row(vec![
        "Estimated Cost",
        &format!("${:.6} USD", detail.estimated_cost_usd),
    ]);

    println!("\n=== SESSION SUMMARY ===");
    println!("{}", table);
}

pub fn print_files_table(files: &[FileRelevanceOut]) {
    let mut table = Table::new();
    table
        .load_preset(UTF8_FULL)
        .apply_modifier(UTF8_ROUND_CORNERS)
        .set_header(vec![
            "File Path",
            "Tokens Cost",
            "Symbol Overlap",
            "Embed Sim",
            "Relevance Score",
            "Status",
        ]);

    for file in files {
        table.add_row(vec![
            file.file_path.clone(),
            file.tokens_cost.to_string(),
            format!("{:.3}", file.symbol_overlap_score),
            format!("{:.3}", file.embedding_similarity_score),
            relevance_badge(file.relevance_score).to_string(),
            status_badge(file.is_wasted).to_string(),
        ]);
    }

    println!("\n=== FILE RELEVANCE ANALYSIS ===");
    println!("{}", table);
}

pub fn print_comparison_table(comp: &ComparisonResponse) {
    if comp.sessions.len() < 2 {
        println!("Invalid comparison response: requires 2 sessions");
        return;
    }
    let s1 = &comp.sessions[0];
    let s2 = &comp.sessions[1];

    let mut table = Table::new();
    table
        .load_preset(UTF8_FULL)
        .apply_modifier(UTF8_ROUND_CORNERS)
        .set_header(vec![
            "Metric",
            &format!("Session A ({:.8})", s1.session_id),
            &format!("Session B ({:.8})", s2.session_id),
            "Delta (B - A)",
        ]);

    let tokens_delta_str = format!("{:+}", comp.deltas.tokens_diff);
    let tokens_delta_styled = if comp.deltas.tokens_diff > 0 {
        console::style(tokens_delta_str).red()
    } else {
        console::style(tokens_delta_str).green()
    };

    let cost_delta_str = format!("{:+}", comp.deltas.cost_diff_usd);
    let cost_delta_styled = if comp.deltas.cost_diff_usd > 0.0 {
        console::style(cost_delta_str).red()
    } else {
        console::style(cost_delta_str).green()
    };

    let pct_delta_str = format!("{:+}%", comp.deltas.wasted_pct_diff);
    let pct_delta_styled = if comp.deltas.wasted_pct_diff > 0.0 {
        console::style(pct_delta_str).red()
    } else {
        console::style(pct_delta_str).green()
    };

    table.add_row(vec!["Provider", &s1.provider, &s2.provider, "-"]);
    table.add_row(vec![
        "Model",
        s1.model.as_deref().unwrap_or("unknown"),
        s2.model.as_deref().unwrap_or("unknown"),
        "-",
    ]);
    table.add_row(vec![
        "Total Tokens",
        &s1.total_tokens.to_string(),
        &s2.total_tokens.to_string(),
        &tokens_delta_styled.to_string(),
    ]);
    table.add_row(vec![
        "Wasted Context %",
        &wasted_pct_style(s1.wasted_context_pct).to_string(),
        &wasted_pct_style(s2.wasted_context_pct).to_string(),
        &pct_delta_styled.to_string(),
    ]);
    table.add_row(vec![
        "Estimated Cost",
        &format!("${:.6}", s1.estimated_cost_usd),
        &format!("${:.6}", s2.estimated_cost_usd),
        &cost_delta_styled.to_string(),
    ]);
    table.add_row(vec![
        "File Count",
        &s1.file_count.to_string(),
        &s2.file_count.to_string(),
        &format!("{:+}", s2.file_count - s1.file_count),
    ]);
    table.add_row(vec![
        "Duration",
        &format!("{}ms", s1.duration_ms),
        &format!("{}ms", s2.duration_ms),
        &format!("{:+}", s2.duration_ms - s1.duration_ms),
    ]);

    println!("\n=== SESSION COMPARISON ===");
    println!("{}", table);

    println!("\n=== FILE OVERLAP ===");
    println!("Shared Files ({}):", comp.file_overlap.shared_files.len());
    for f in &comp.file_overlap.shared_files {
        println!("  • {}", f);
    }
    println!("Only in Session A ({}):", comp.file_overlap.only_in_first.len());
    for f in &comp.file_overlap.only_in_first {
        println!("  • {}", f);
    }
    println!("Only in Session B ({}):", comp.file_overlap.only_in_second.len());
    for f in &comp.file_overlap.only_in_second {
        println!("  • {}", f);
    }
}

pub fn print_optimization_plan_table(plan: &OptimizationPlan) {
    let mut table = Table::new();
    table
        .load_preset(UTF8_FULL)
        .apply_modifier(UTF8_ROUND_CORNERS)
        .set_header(vec![
            "File Path",
            "Original Tokens",
            "Relevance",
            "Action",
            "New Tokens",
            "Details",
        ]);

    fn add_files(table: &mut Table, files: &[AllocatedFile], action: &'static str, action_color: console::Color) {
        for f in files {
            let orig = f.tokens_cost;
            let rel = f.relevance_score;
            let new_tokens = match action {
                "INCLUDED" => orig,
                "COMPRESSED" => f.estimated_compressed_tokens.unwrap_or(orig),
                _ => 0,
            };

            let details = match action {
                "COMPRESSED" => f.summary.as_deref().unwrap_or("Summarized with LLM").to_string(),
                "EXCLUDED" => "Removed to fit budget".to_string(),
                _ => "Kept in full context".to_string(),
            };

            // Truncate details if long
            let details_short = if details.len() > 50 {
                format!("{}...", &details[..47])
            } else {
                details
            };

            table.add_row(vec![
                f.file_path.clone(),
                orig.to_string(),
                format!("{:.3}", rel),
                console::style(action).fg(action_color).to_string(),
                new_tokens.to_string(),
                details_short,
            ]);
        }
    }

    add_files(&mut table, &plan.included, "INCLUDED", console::Color::Green);
    add_files(&mut table, &plan.compressed, "COMPRESSED", console::Color::Yellow);
    add_files(&mut table, &plan.excluded, "EXCLUDED", console::Color::Red);

    println!("\n=== OPTIMIZATION PLAN ===");
    println!("{}", table);

    println!("\n=== OPTIMIZATION METRICS ===");
    println!("Token Budget: {}", plan.token_budget);
    println!("Estimated Token Savings: {}", plan.estimated_token_savings);
    println!("Estimated Cost Savings: ${:.6} USD", plan.estimated_cost_savings_usd);
}
