//! Best-effort hardware detection for "Import this computer". No admin rights, nothing installed.
pub mod linux;
pub mod macos;
#[cfg(test)]
mod tests;

use serde_json::Value;
use std::process::{Command, Stdio};
use std::time::Duration;

#[allow(dead_code)]
fn run(cmd: &str, args: &[&str], secs: u64) -> Option<String> {
    let mut c = Command::new(cmd);
    c.args(args).stdin(Stdio::null()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        c.creation_flags(0x0800_0000);
    }
    let mut child = c.spawn().ok()?;
    let mut out = child.stdout.take()?;
    let (tx, rx) = std::sync::mpsc::channel();
    std::thread::spawn(move || {
        let mut s = String::new();
        let _ = std::io::Read::read_to_string(&mut out, &mut s);
        let _ = tx.send(s);
    });
    match rx.recv_timeout(Duration::from_secs(secs)) {
        Ok(s) => {
            let ok = child.wait().map(|st| st.success()).unwrap_or(false);
            ok.then_some(s)
        }
        Err(_) => {
            let _ = child.kill();
            None
        }
    }
}

#[cfg(windows)]
fn collect() -> Result<Value, String> {
    let script = std::env::temp_dir().join("machine-construct-detect.ps1");
    std::fs::write(&script, include_str!("detect.ps1")).map_err(|e| e.to_string())?;
    let path = script.to_string_lossy().to_string();
    let out = run("powershell.exe", &["-NoProfile", "-NonInteractive", "-ExecutionPolicy", "Bypass", "-File", &path], 60)
        .ok_or("Couldn't read this computer's hardware.")?;
    let _ = std::fs::remove_file(&script);
    serde_json::from_str(out.trim()).map_err(|e| format!("Unexpected hardware report: {e}"))
}

#[cfg(target_os = "linux")]
fn collect() -> Result<Value, String> {
    use std::collections::HashMap;
    let read = |p: &str| std::fs::read_to_string(p).unwrap_or_default();
    let mut dmi = HashMap::new();
    for k in ["board_vendor", "board_name", "sys_vendor", "product_name", "chassis_type"] {
        if let Ok(v) = std::fs::read_to_string(format!("/sys/class/dmi/id/{k}")) {
            dmi.insert(k, v);
        }
    }
    let os = read("/etc/os-release")
        .lines()
        .find_map(|l| l.strip_prefix("PRETTY_NAME=").map(|v| v.trim_matches('"').to_string()));
    // dmidecode only works with root; it simply fails otherwise (never prompts).
    let dmidecode = run("dmidecode", &["-t", "17"], 10);
    let lspci = run("lspci", &["-mmnn"], 10).unwrap_or_default();
    let lsblk = run("lsblk", &["-d", "-b", "-J", "-o", "NAME,MODEL,SIZE,ROTA,TRAN,TYPE"], 10).unwrap_or_else(|| "{}".into());
    let cpuinfo = read("/proc/cpuinfo");
    let meminfo = read("/proc/meminfo");
    Ok(linux::normalize_linux(&linux::LinuxInputs {
        cpuinfo: &cpuinfo,
        meminfo: &meminfo,
        dmi,
        dmidecode: dmidecode.as_deref(),
        lspci: &lspci,
        lsblk: &lsblk,
        os: os.as_deref(),
    }))
}

#[cfg(target_os = "macos")]
fn collect() -> Result<Value, String> {
    let out = run(
        "/usr/sbin/system_profiler",
        &["SPHardwareDataType", "SPDisplaysDataType", "SPNVMeDataType", "SPSerialATADataType", "SPMemoryDataType", "-json"],
        60,
    )
    .ok_or("Couldn't read this Mac's hardware.")?;
    let v: Value = serde_json::from_str(&out).map_err(|e| e.to_string())?;
    Ok(macos::normalize_macos(&v))
}

#[cfg(not(any(windows, target_os = "linux", target_os = "macos")))]
fn collect() -> Result<Value, String> {
    Err("Hardware detection isn't supported on this system.".into())
}

#[tauri::command]
pub async fn hardware_detect() -> Result<Value, String> {
    tauri::async_runtime::spawn_blocking(collect).await.map_err(|e| e.to_string())?
}

#[cfg(test)]
pub(crate) fn collect_for_test() -> Result<Value, String> {
    collect()
}
