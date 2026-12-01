//! Runs assistant turns through the user's own Claude Code and serves the app's tools to it.
use super::args::{build_args, TurnOptions};
use super::discover::find_claude;
use super::mcp::{handle_rpc, tool_result, RpcOutcome};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::io::{BufRead, BufReader, Read, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::mpsc;
use std::sync::{Arc, Mutex};
use std::time::Duration;
use tauri::{AppHandle, Emitter, Manager};

#[cfg(windows)]
use std::os::windows::process::CommandExt;
#[cfg(windows)]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

struct Server {
    port: u16,
    token: String,
}

#[derive(Default)]
pub struct CliRuntime {
    server: Mutex<Option<Server>>,
    tools: Arc<Mutex<Value>>,
    pending: Arc<Mutex<HashMap<String, mpsc::Sender<(String, bool)>>>>,
    children: Arc<Mutex<HashMap<String, Child>>>,
}

fn command_for(path: &Path) -> Command {
    let is_cmd = path.extension().and_then(|e| e.to_str()).map_or(false, |e| e.eq_ignore_ascii_case("cmd"));
    #[allow(unused_mut)]
    let mut c = if is_cmd {
        let mut c = Command::new("cmd");
        c.arg("/C").arg(path);
        c
    } else {
        Command::new(path)
    };
    #[cfg(windows)]
    c.creation_flags(CREATE_NO_WINDOW);
    // GUI apps (notably on macOS) start with a minimal PATH; an npm-installed `claude` needs
    // `node` next to it or in the usual Homebrew locations.
    #[cfg(not(windows))]
    {
        let mut dirs: Vec<PathBuf> = path.parent().map(|p| vec![p.to_path_buf()]).unwrap_or_default();
        dirs.extend(["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", "/bin"].iter().map(PathBuf::from));
        if let Some(existing) = std::env::var_os("PATH") {
            dirs.extend(std::env::split_paths(&existing));
        }
        if let Ok(joined) = std::env::join_paths(dirs) {
            c.env("PATH", joined);
        }
    }
    c
}

fn run_with_timeout(mut cmd: Command, secs: u64) -> Result<String, String> {
    let mut child = cmd.stdout(Stdio::piped()).stderr(Stdio::null()).stdin(Stdio::null()).spawn().map_err(|e| e.to_string())?;
    let mut out = child.stdout.take().unwrap();
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = out.read_to_string(&mut s);
        let _ = tx.send(s);
    });
    match rx.recv_timeout(Duration::from_secs(secs)) {
        Ok(s) => {
            let _ = child.wait();
            Ok(s)
        }
        Err(_) => {
            let _ = child.kill();
            Err("timed out".into())
        }
    }
}

fn random_token() -> String {
    use std::collections::hash_map::RandomState;
    use std::hash::{BuildHasher, Hasher};
    (0..4)
        .map(|_| {
            let mut h = RandomState::new().build_hasher();
            h.write_u128(std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
            format!("{:016x}", h.finish())
        })
        .collect()
}

fn workspace(app: &AppHandle) -> Result<PathBuf, String> {
    let dir = app.path().app_data_dir().map_err(|e| e.to_string())?.join("assistant-workspace");
    std::fs::create_dir_all(&dir).map_err(|e| e.to_string())?;
    Ok(dir)
}

impl CliRuntime {
    fn ensure_server(&self, app: &AppHandle) -> Result<(u16, String), String> {
        let mut guard = self.server.lock().unwrap();
        if let Some(s) = guard.as_ref() {
            return Ok((s.port, s.token.clone()));
        }
        let server = tiny_http::Server::http("127.0.0.1:0").map_err(|e| e.to_string())?;
        let port = server.server_addr().to_ip().map(|a| a.port()).ok_or("no port")?;
        let token = random_token();
        let (tools, pending, app2, tok) = (self.tools.clone(), self.pending.clone(), app.clone(), token.clone());
        std::thread::spawn(move || {
            for req in server.incoming_requests() {
                let (tools, pending, app, tok) = (tools.clone(), pending.clone(), app2.clone(), tok.clone());
                std::thread::spawn(move || serve(req, &tools, &pending, &app, &tok));
            }
        });
        *guard = Some(Server { port, token: token.clone() });
        Ok((port, token))
    }
}

fn respond(req: tiny_http::Request, status: u16, body: Option<Value>) {
    let mut r = match body {
        Some(b) => tiny_http::Response::from_string(b.to_string()).with_status_code(status),
        None => tiny_http::Response::from_string(String::new()).with_status_code(status),
    };
    if let Ok(h) = tiny_http::Header::from_bytes(&b"Content-Type"[..], &b"application/json"[..]) {
        r.add_header(h);
    }
    let _ = req.respond(r);
}

fn serve(mut req: tiny_http::Request, tools: &Arc<Mutex<Value>>, pending: &Arc<Mutex<HashMap<String, mpsc::Sender<(String, bool)>>>>, app: &AppHandle, token: &str) {
    let authorized = req
        .headers()
        .iter()
        .any(|h| h.field.equiv("Authorization") && h.value.as_str() == format!("Bearer {token}"));
    let url = req.url().to_string();
    let Some(turn_id) = url.strip_prefix("/mcp/").map(|s| s.split('?').next().unwrap_or("").to_string()) else {
        return respond(req, 404, None);
    };
    if !authorized {
        return respond(req, 401, None);
    }
    if *req.method() != tiny_http::Method::Post {
        return respond(req, 405, None);
    }
    let mut body = String::new();
    if req.as_reader().read_to_string(&mut body).is_err() {
        return respond(req, 400, None);
    }
    let Ok(msg) = serde_json::from_str::<Value>(&body) else {
        return respond(req, 400, None);
    };
    let tool_list = tools.lock().unwrap().clone();
    match handle_rpc(&msg, &tool_list) {
        RpcOutcome::Accepted => respond(req, 202, None),
        RpcOutcome::Reply(v) => respond(req, 200, Some(v)),
        RpcOutcome::Call { id, name, arguments } => {
            let call_id = format!("{}-{}", turn_id, random_token());
            let (tx, rx) = mpsc::channel();
            pending.lock().unwrap().insert(call_id.clone(), tx);
            let _ = app.emit("assistant-cli-tool", json!({ "turnId": turn_id, "callId": call_id, "name": name, "arguments": arguments }));
            let reply = match rx.recv_timeout(Duration::from_secs(240)) {
                Ok((text, is_error)) => tool_result(id, &text, is_error),
                Err(_) => tool_result(id, "The app didn't answer in time.", true),
            };
            pending.lock().unwrap().remove(&call_id);
            respond(req, 200, Some(reply));
        }
    }
}

// ---------- commands ----------

#[tauri::command]
pub fn assistant_cli_status() -> Value {
    let Some(path) = find_claude() else {
        return json!({ "found": false });
    };
    let version = run_with_timeout({ let mut c = command_for(&path); c.arg("--version"); c }, 15)
        .map(|s| s.trim().to_string())
        .unwrap_or_default();
    // Only the sign-in state is read; credentials stay inside Claude Code.
    let auth = run_with_timeout({ let mut c = command_for(&path); c.args(["auth", "status", "--json"]); c }, 20)
        .ok()
        .and_then(|s| serde_json::from_str::<Value>(&s).ok())
        .unwrap_or(json!({}));
    json!({
        "found": true,
        "path": path.to_string_lossy(),
        "version": version,
        "loggedIn": auth.get("loggedIn").and_then(|v| v.as_bool()).unwrap_or(false),
        "authMethod": auth.get("authMethod"),
        "subscriptionType": auth.get("subscriptionType"),
    })
}

/// Open a terminal running Claude Code's own sign-in flow.
#[tauri::command]
pub fn assistant_cli_login() -> Result<(), String> {
    let path = find_claude().ok_or("Claude Code isn't installed")?;
    let p = path.to_string_lossy().to_string();
    #[cfg(windows)]
    {
        Command::new("cmd").args(["/C", "start", "Sign in", "cmd", "/K", &p, "auth", "login"]).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(target_os = "macos")]
    {
        let script = format!("tell application \"Terminal\" to do script \"'{}' auth login\"", p.replace('\'', "'\\''"));
        Command::new("osascript").args(["-e", &script, "-e", "tell application \"Terminal\" to activate"]).spawn().map_err(|e| e.to_string())?;
    }
    #[cfg(all(unix, not(target_os = "macos")))]
    {
        let terms: [(&str, &[&str]); 4] = [("x-terminal-emulator", &["-e"]), ("gnome-terminal", &["--"]), ("konsole", &["-e"]), ("xterm", &["-e"])];
        let mut ok = false;
        for (t, pre) in terms {
            if Command::new(t).args(pre).arg(&p).args(["auth", "login"]).spawn().is_ok() {
                ok = true;
                break;
            }
        }
        if !ok {
            return Err("No terminal found. Run `claude auth login` in a terminal.".into());
        }
    }
    Ok(())
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
pub fn assistant_cli_start(
    app: AppHandle,
    state: tauri::State<'_, CliRuntime>,
    turn_id: String,
    message: Value,
    system_prompt: String,
    tools: Value,
    session_id: String,
    resume: bool,
    effort: Option<String>,
    model: Option<String>,
) -> Result<(), String> {
    if !turn_id.chars().all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-') || session_id.len() > 64 {
        return Err("invalid ids".into());
    }
    let path = find_claude().ok_or("Claude Code isn't installed on this computer.")?;
    *state.tools.lock().unwrap() = tools;
    let (port, token) = state.ensure_server(&app)?;
    let ws = workspace(&app)?;
    let mcp_path = ws.join(format!("mcp-{turn_id}.json"));
    let prompt_path = ws.join("system-prompt.txt");
    let mcp = json!({ "mcpServers": { "mc": { "type": "http", "url": format!("http://127.0.0.1:{port}/mcp/{turn_id}"), "headers": { "Authorization": format!("Bearer {token}") } } } });
    std::fs::write(&mcp_path, mcp.to_string()).map_err(|e| e.to_string())?;
    std::fs::write(&prompt_path, system_prompt).map_err(|e| e.to_string())?;

    let args = build_args(&TurnOptions {
        session_id,
        resume,
        effort,
        model,
        mcp_config: mcp_path.to_string_lossy().into(),
        system_prompt_file: prompt_path.to_string_lossy().into(),
    });
    let mut child = command_for(&path)
        .args(&args)
        .current_dir(&ws)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| format!("Couldn't start Claude Code: {e}"))?;

    let line = json!({ "type": "user", "message": message }).to_string();
    if let Some(mut stdin) = child.stdin.take() {
        stdin.write_all(line.as_bytes()).map_err(|e| e.to_string())?;
        stdin.write_all(b"\n").map_err(|e| e.to_string())?;
    }
    let stdout = child.stdout.take().unwrap();
    let stderr = child.stderr.take().unwrap();
    state.children.lock().unwrap().insert(turn_id.clone(), child);

    let stderr_buf = Arc::new(Mutex::new(String::new()));
    {
        let buf = stderr_buf.clone();
        std::thread::spawn(move || {
            let mut s = String::new();
            let _ = BufReader::new(stderr).read_to_string(&mut s);
            *buf.lock().unwrap() = s.chars().rev().take(4000).collect::<String>().chars().rev().collect();
        });
    }
    let children = state.children.clone();
    std::thread::spawn(move || {
        for line in BufReader::new(stdout).lines().map_while(Result::ok) {
            if line.trim().is_empty() {
                continue;
            }
            let _ = app.emit("assistant-cli-event", json!({ "turnId": turn_id, "line": line }));
        }
        let code = children.lock().unwrap().remove(&turn_id).and_then(|mut c| c.wait().ok()).and_then(|s| s.code());
        std::thread::sleep(Duration::from_millis(100));
        let stderr = stderr_buf.lock().unwrap().clone();
        let _ = std::fs::remove_file(&mcp_path);
        let _ = app.emit("assistant-cli-exit", json!({ "turnId": turn_id, "code": code, "stderr": stderr }));
    });
    Ok(())
}

#[tauri::command]
pub fn assistant_cli_cancel(state: tauri::State<'_, CliRuntime>, turn_id: String) {
    if let Some(c) = state.children.lock().unwrap().get_mut(&turn_id) {
        let _ = c.kill();
    }
}

#[tauri::command]
pub fn assistant_cli_tool_result(state: tauri::State<'_, CliRuntime>, call_id: String, content: String, is_error: bool) {
    if let Some(tx) = state.pending.lock().unwrap().get(&call_id) {
        let _ = tx.send((content, is_error));
    }
}
