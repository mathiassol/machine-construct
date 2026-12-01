use super::args::{build_args, TurnOptions};
use super::discover::find_in;
use super::mcp::{handle_rpc, RpcOutcome};
use serde_json::json;

fn tools() -> serde_json::Value {
    json!([{ "name": "add_part", "description": "Add", "input_schema": { "type": "object", "properties": {} } }])
}

#[test]
fn initialize_echoes_protocol_and_offers_tools() {
    let out = handle_rpc(&json!({"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-06-18"}}), &tools());
    match out {
        RpcOutcome::Reply(v) => {
            assert_eq!(v["id"], 1);
            assert_eq!(v["result"]["protocolVersion"], "2025-06-18");
            assert!(v["result"]["capabilities"]["tools"].is_object());
        }
        _ => panic!("expected reply"),
    }
}

#[test]
fn tools_list_maps_input_schema_to_mcp_shape() {
    let out = handle_rpc(&json!({"jsonrpc":"2.0","id":2,"method":"tools/list"}), &tools());
    let RpcOutcome::Reply(v) = out else { panic!() };
    assert_eq!(v["result"]["tools"][0]["name"], "add_part");
    assert!(v["result"]["tools"][0]["inputSchema"].is_object());
}

#[test]
fn tools_call_is_handed_to_the_app() {
    let out = handle_rpc(&json!({"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"add_part","arguments":{"slot":"cpu"}}}), &tools());
    let RpcOutcome::Call { id, name, arguments } = out else { panic!() };
    assert_eq!(id, json!(3));
    assert_eq!(name, "add_part");
    assert_eq!(arguments["slot"], "cpu");
}

#[test]
fn notifications_get_no_body_and_unknown_methods_error() {
    assert!(matches!(handle_rpc(&json!({"jsonrpc":"2.0","method":"notifications/initialized"}), &tools()), RpcOutcome::Accepted));
    let RpcOutcome::Reply(v) = handle_rpc(&json!({"jsonrpc":"2.0","id":9,"method":"nope"}), &tools()) else { panic!() };
    assert_eq!(v["error"]["code"], -32601);
}

#[test]
fn args_restrict_tools_and_resume_sessions() {
    let first = build_args(&TurnOptions { session_id: "11111111-1111-4111-8111-111111111111".into(), resume: false, effort: Some("medium".into()), model: None, mcp_config: "m.json".into(), system_prompt_file: "s.txt".into() });
    let s = first.join(" ");
    assert!(first.iter().any(|a| a == "--strict-mcp-config"));
    assert!(s.contains("--tools WebSearch"));
    assert!(s.contains("--allowedTools mcp__mc,WebSearch"));
    assert!(s.contains("--session-id 11111111-1111-4111-8111-111111111111"));
    assert!(s.contains("--input-format stream-json") && s.contains("--output-format stream-json"));
    assert!(s.contains("--effort medium"));
    assert!(!s.contains("--resume"));
    let later = build_args(&TurnOptions { resume: true, ..TurnOptions { session_id: "x".into(), resume: false, effort: None, model: None, mcp_config: "m".into(), system_prompt_file: "s".into() } });
    assert!(later.join(" ").contains("--resume x"));
    // Never strips authentication: no flags that disable sign-in methods.
    assert!(!later.iter().any(|a| a.contains("bare") || a.contains("api-key")));
}

#[test]
fn finds_claude_in_given_dirs() {
    let dir = tempfile::tempdir().unwrap();
    let name = if cfg!(windows) { "claude.exe" } else { "claude" };
    std::fs::write(dir.path().join(name), b"").unwrap();
    let found = find_in(&[dir.path().to_path_buf()]).expect("found");
    assert!(found.ends_with(name));
    let empty = tempfile::tempdir().unwrap();
    assert!(find_in(&[empty.path().to_path_buf()]).is_none());
}
