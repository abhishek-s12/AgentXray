// WARNING / NOTICE:
// formatting/badges.rs defines the exact same severity/relevance thresholds as the frontend and Python CLI.
// Thresholds:
// Wasted context pct:
//   - < 15%: Green
//   - 15% - 40%: Yellow
//   - > 40%: Red
// Relevance score:
//   - >= 0.6: Green
//   - >= 0.2 and < 0.6: Yellow
//   - < 0.2: Red
// Severity:
//   - "high": Red
//   - "medium": Yellow
//   - "low": Cyan / Blue
//
// This is the third surface implementing this visual language independently (no shared code across languages).
// This is a known cross-language consistency risk if thresholds ever change.

pub fn wasted_pct_style(pct: f64) -> console::StyledObject<String> {
    let text = format!("{:.1}%", pct);
    if pct >= 40.0 {
        console::style(text).red().bold()
    } else if pct >= 15.0 {
        console::style(text).yellow().bold()
    } else {
        console::style(text).green().bold()
    }
}

pub fn relevance_badge(score: f64) -> console::StyledObject<String> {
    let text = format!("{:.3}", score);
    if score >= 0.6 {
        console::style(text).green()
    } else if score >= 0.2 {
        console::style(text).yellow()
    } else {
        console::style(text).red().bold()
    }
}

pub fn status_badge(is_wasted: bool) -> console::StyledObject<&'static str> {
    if is_wasted {
        console::style("WASTED").red().bold()
    } else {
        console::style("RELEVANT").green()
    }
}

pub fn severity_badge(severity: &str) -> console::StyledObject<String> {
    let text = severity.to_uppercase();
    match severity.to_lowercase().as_str() {
        "high" => console::style(text).red().bold(),
        "medium" => console::style(text).yellow(),
        _ => console::style(text).cyan(),
    }
}
