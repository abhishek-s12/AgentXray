use crate::api_client::ApiClient;
use anyhow::{anyhow, Result};
use std::io;
use crossterm::{
    event::{self, Event, KeyCode},
    execute,
    terminal::{disable_raw_mode, enable_raw_mode, EnterAlternateScreen, LeaveAlternateScreen},
};
use ratatui::{
    backend::CrosstermBackend,
    layout::{Constraint, Direction, Layout},
    style::{Color, Modifier, Style},
    widgets::{Block, Borders, Paragraph, Wrap},
    Terminal,
};

/// A Drop guard to guarantee alternate screen exit and raw mode disabling,
/// preventing terminal corruption even on panic or error.
struct TerminalGuard;

impl TerminalGuard {
    fn init() -> Result<Self> {
        enable_raw_mode()?;
        execute!(io::stdout(), EnterAlternateScreen)?;
        Ok(TerminalGuard)
    }
}

impl Drop for TerminalGuard {
    fn drop(&mut self) {
        let _ = disable_raw_mode();
        let _ = execute!(io::stdout(), LeaveAlternateScreen);
    }
}

pub async fn run(client: &ApiClient, session_id: &str) -> Result<()> {
    // 1. Fetch full replay event stream
    println!("Loading session history...");
    let mut cursor = None;
    let mut events = Vec::new();
    loop {
        let replay = client.get_session_replay(session_id, cursor.as_deref(), 250).await?;
        events.extend(replay.events);
        if replay.next_cursor.is_none() {
            break;
        }
        cursor = replay.next_cursor;
    }

    if events.is_empty() {
        return Err(anyhow!("No events found in session '{}' to replay.", session_id));
    }

    // 2. Initialize terminal TUI
    let _guard = TerminalGuard::init()?;
    let backend = CrosstermBackend::new(io::stdout());
    let mut terminal = Terminal::new(backend)?;

    let mut current_idx = 0;

    loop {
        terminal.draw(|f| {
            let size = f.size();
            let chunks = Layout::default()
                .direction(Direction::Vertical)
                .margin(1)
                .constraints([
                    Constraint::Length(3), // Header
                    Constraint::Min(10),   // Content
                    Constraint::Length(3), // Footer / Keybindings
                ])
                .split(size);

            let event = &events[current_idx];

            // Render Header
            let header_text = format!(
                " AgentXray Session Debugger - Session: {} [Event {} of {}]",
                session_id,
                current_idx + 1,
                events.len()
            );
            let header = Paragraph::new(header_text)
                .block(Block::default().borders(Borders::ALL).border_style(Style::default().fg(Color::Blue)));
            f.render_widget(header, chunks[0]);

            // Render Content (Split Left/Right)
            let content_chunks = Layout::default()
                .direction(Direction::Horizontal)
                .constraints([
                    Constraint::Percentage(60), // Left: Event Payload
                    Constraint::Percentage(40), // Right: Stats
                ])
                .split(chunks[1]);

            // Left panel: Event metadata
            let meta_json = serde_json::to_string_pretty(&event.metadata).unwrap_or_default();
            let payload_text = format!(
                "Event Type: {}\nTimestamp: {}\nDuration: {}ms\nParent Event ID: {}\n\nMetadata payload:\n{}",
                event.r#type,
                event.timestamp,
                event.duration_ms.map_or("N/A".to_string(), |d| d.to_string()),
                event.parent_id.as_deref().unwrap_or("None"),
                meta_json
            );
            let left_panel = Paragraph::new(payload_text)
                .wrap(Wrap { trim: false })
                .block(Block::default().title(" Event Details ").borders(Borders::ALL));
            f.render_widget(left_panel, content_chunks[0]);

            // Right panel: Cumulative Stats
            let wasted_pct = event.cumulative_wasted_pct;
            let wasted_color = if wasted_pct >= 40.0 {
                Color::Red
            } else if wasted_pct >= 15.0 {
                Color::Yellow
            } else {
                Color::Green
            };

            let stats_text = format!(
                "Cumulative Input Tokens: {}\nCumulative Output Tokens: {}\n\nWasted Context Percentage:\n",
                event.cumulative_tokens_in,
                event.cumulative_tokens_out
            );

            // Create colored wasted block
            let wasted_gauge_block = format!("  ==> {:.2}% <==", wasted_pct);

            let right_panel = Paragraph::new(vec![
                ratatui::text::Line::from(stats_text),
                ratatui::text::Line::from(ratatui::text::Span::styled(
                    wasted_gauge_block,
                    Style::default().fg(wasted_color).add_modifier(Modifier::BOLD)
                )),
                ratatui::text::Line::from(format!(
                    "\n\n\nEvent cost details:\nInput tokens this event: {}\nOutput tokens this event: {}",
                    event.tokens_in.unwrap_or(0),
                    event.tokens_out.unwrap_or(0)
                ))
            ])
            .block(Block::default().title(" Cumulative Statistics ").borders(Borders::ALL));

            f.render_widget(right_panel, content_chunks[1]);

            // Render Footer
            let footer = Paragraph::new(" [Space/Enter] Next Event | [B] Previous Event | [Q] Quit Debugger ")
                .block(Block::default().borders(Borders::ALL).border_style(Style::default().fg(Color::DarkGray)));
            f.render_widget(footer, chunks[2]);
        })?;

        // 3. Process TUI inputs
        if event::poll(std::time::Duration::from_millis(200))? {
            if let Event::Key(key) = event::read()? {
                match key.code {
                    KeyCode::Char('q') | KeyCode::Char('Q') => {
                        break;
                    }
                    KeyCode::Char(' ') | KeyCode::Enter => {
                        if current_idx < events.len() - 1 {
                            current_idx += 1;
                        }
                    }
                    KeyCode::Char('b') | KeyCode::Char('B') | KeyCode::Backspace => {
                        if current_idx > 0 {
                            current_idx -= 1;
                        }
                    }
                    _ => {}
                }
            }
        }
    }

    Ok(())
}
