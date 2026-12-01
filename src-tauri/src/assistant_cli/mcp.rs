//! Minimal MCP server logic (JSON-RPC over Streamable HTTP, JSON responses only).
//! Exposes the app's assistant tools to the user's Claude Code session.
use serde_json::{json, Value};

pub enum RpcOutcome {
    /// Respond immediately with this JSON-RPC message.
    Reply(Value),
    /// A tool call that must be executed by the app before replying.
    Call { id: Value, name: String, arguments: Value },
    /// Notification: HTTP 202, no body.
    Accepted,
}

const SERVER_NAME: &str = "machine-construct";

pub fn handle_rpc(req: &Value, tools: &Value) -> RpcOutcome {
    let id = req.get("id").cloned();
    let method = req.get("method").and_then(|m| m.as_str()).unwrap_or("");
    let Some(id) = id else {
        return RpcOutcome::Accepted;
    };
    match method {
        "initialize" => {
            let version = req
                .pointer("/params/protocolVersion")
                .and_then(|v| v.as_str())
                .unwrap_or("2025-06-18");
            RpcOutcome::Reply(json!({
                "jsonrpc": "2.0",
                "id": id,
                "result": {
                    "protocolVersion": version,
                    "capabilities": { "tools": { "listChanged": false } },
                    "serverInfo": { "name": SERVER_NAME, "version": env!("CARGO_PKG_VERSION") }
                }
            }))
        }
        "ping" => RpcOutcome::Reply(json!({ "jsonrpc": "2.0", "id": id, "result": {} })),
        "tools/list" => {
            let list: Vec<Value> = tools
                .as_array()
                .map(|arr| {
                    arr.iter()
                        .map(|t| {
                            json!({
                                "name": t.get("name"),
                                "description": t.get("description"),
                                "inputSchema": t.get("input_schema").cloned().unwrap_or_else(|| json!({ "type": "object" })),
                            })
                        })
                        .collect()
                })
                .unwrap_or_default();
            RpcOutcome::Reply(json!({ "jsonrpc": "2.0", "id": id, "result": { "tools": list } }))
        }
        "tools/call" => RpcOutcome::Call {
            id,
            name: req.pointer("/params/name").and_then(|n| n.as_str()).unwrap_or("").to_string(),
            arguments: req.pointer("/params/arguments").cloned().unwrap_or_else(|| json!({})),
        },
        _ => RpcOutcome::Reply(json!({
            "jsonrpc": "2.0",
            "id": id,
            "error": { "code": -32601, "message": format!("method not found: {method}") }
        })),
    }
}

pub fn tool_result(id: Value, text: &str, is_error: bool) -> Value {
    json!({
        "jsonrpc": "2.0",
        "id": id,
        "result": { "content": [{ "type": "text", "text": text }], "isError": is_error }
    })
}
