//! Command-line for one headless assistant turn. Built-in tools are limited to web search; the
//! app's own tools come from its MCP server. No flag here touches authentication.

pub struct TurnOptions {
    pub session_id: String,
    pub resume: bool,
    pub effort: Option<String>,
    pub model: Option<String>,
    pub mcp_config: String,
    pub system_prompt_file: String,
}

pub fn build_args(o: &TurnOptions) -> Vec<String> {
    let mut a: Vec<String> = [
        "-p",
        "--input-format",
        "stream-json",
        "--output-format",
        "stream-json",
        "--verbose",
        "--include-partial-messages",
        "--tools",
        "WebSearch",
        "--allowedTools",
        "mcp__mc,WebSearch",
        "--strict-mcp-config",
        "--setting-sources",
        "",
        "--disable-slash-commands",
    ]
    .iter()
    .map(|s| s.to_string())
    .collect();
    a.extend(["--mcp-config".into(), o.mcp_config.clone()]);
    a.extend(["--system-prompt-file".into(), o.system_prompt_file.clone()]);
    if o.resume {
        a.extend(["--resume".into(), o.session_id.clone()]);
    } else {
        a.extend(["--session-id".into(), o.session_id.clone()]);
    }
    if let Some(e) = &o.effort {
        a.extend(["--effort".into(), e.clone()]);
    }
    if let Some(m) = &o.model {
        a.extend(["--model".into(), m.clone()]);
    }
    a
}
