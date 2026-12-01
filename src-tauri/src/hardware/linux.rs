//! Linux hardware normaliser: /proc, /sys/class/dmi/id, lspci -mmnn, lsblk -J and (when permitted) dmidecode.
use serde_json::{json, Value};
use std::collections::HashMap;

pub struct LinuxInputs<'a> {
    pub cpuinfo: &'a str,
    pub meminfo: &'a str,
    pub dmi: HashMap<&'static str, String>,
    pub dmidecode: Option<&'a str>,
    pub lspci: &'a str,
    pub lsblk: &'a str,
    pub os: Option<&'a str>,
}

fn field<'a>(text: &'a str, key: &str) -> Option<&'a str> {
    text.lines().find_map(|l| {
        let (k, v) = l.split_once(':')?;
        (k.trim() == key).then(|| v.trim())
    })
}

fn chassis(code: Option<&String>) -> &'static str {
    match code.and_then(|c| c.trim().parse::<u32>().ok()) {
        Some(8..=12) | Some(14) | Some(18) | Some(21) | Some(30..=32) => "laptop",
        Some(17) | Some(23) | Some(28) => "server",
        _ => "desktop",
    }
}

fn strip_id(s: &str) -> &str {
    // "NVIDIA Corporation [10de]" -> "NVIDIA Corporation"
    match s.rfind(" [") {
        Some(i) if s.ends_with(']') => &s[..i],
        _ => s,
    }
}

fn last_id(s: &str) -> Option<&str> {
    let i = s.rfind('[')?;
    s.get(i + 1..s.len() - 1)
}

fn short_vendor(v: &str) -> &str {
    let l = v.to_lowercase();
    if l.contains("nvidia") {
        "NVIDIA"
    } else if l.contains("advanced micro devices") || l.contains("amd") {
        "AMD"
    } else if l.contains("intel") {
        "Intel"
    } else {
        v
    }
}

fn parse_gpus(lspci: &str) -> Vec<Value> {
    lspci
        .lines()
        .filter_map(|line| {
            let quoted: Vec<&str> = line.split('"').skip(1).step_by(2).collect();
            if quoted.len() < 3 {
                return None;
            }
            let class = quoted[0].to_lowercase();
            if !(class.contains("vga") || class.contains("3d controller") || class.contains("display controller")) {
                return None;
            }
            let vendor = short_vendor(strip_id(quoted[1]));
            let device = strip_id(quoted[2]);
            // Marketing name sits in brackets: "AD104 [GeForce RTX 4070]".
            let marketing = device.find('[').and_then(|i| device.get(i + 1..device.len().saturating_sub(1)));
            let (name, integrated) = match marketing {
                Some(m) => (format!("{vendor} {m}"), false),
                // No marketing name: AMD/Intel codenames like "Raphael" are integrated graphics.
                None => (format!("{vendor} {device}"), vendor == "AMD" || vendor == "Intel"),
            };
            let subsys = quoted.get(3).and_then(|s| last_id(s)).map(|id| id.to_uppercase()).unwrap_or_default();
            Some(json!({ "name": name, "pnp": format!("PCI\\SUBSYS_0000{subsys}"), "integrated": integrated }))
        })
        .collect()
}

fn parse_dmidecode(text: &str) -> Vec<Value> {
    text.split("Memory Device")
        .skip(1)
        .filter_map(|block| {
            let size = field(block, "Size")?;
            let mut parts = size.split_whitespace();
            let n: u64 = parts.next()?.parse().ok()?;
            let unit = parts.next().unwrap_or("MB");
            let bytes = match unit {
                "GB" => n * 1024 * 1024 * 1024,
                "MB" => n * 1024 * 1024,
                _ => return None,
            };
            let speed = field(block, "Speed").and_then(|s| s.split_whitespace().next()?.parse::<u32>().ok());
            Some(json!({
                "vendor": field(block, "Manufacturer"),
                "part": field(block, "Part Number").map(str::trim),
                "bytes": bytes,
                "speed": speed,
                "type": field(block, "Type"),
                "formFactor": field(block, "Form Factor").map(|f| if f.contains("SODIMM") { "SODIMM" } else { "DIMM" }),
            }))
        })
        .collect()
}

fn parse_disks(lsblk: &str) -> Vec<Value> {
    let v: Value = serde_json::from_str(lsblk).unwrap_or(json!({}));
    v.get("blockdevices")
        .and_then(|d| d.as_array())
        .map(|arr| {
            arr.iter()
                .filter(|d| d.get("type").and_then(|t| t.as_str()) == Some("disk"))
                .map(|d| {
                    let rota = match d.get("rota") {
                        Some(Value::Bool(b)) => *b,
                        Some(Value::String(s)) => s == "1",
                        Some(Value::Number(n)) => n.as_u64() == Some(1),
                        _ => false,
                    };
                    let bytes = d.get("size").and_then(|s| s.as_u64().or_else(|| s.as_str()?.parse().ok()));
                    let bus = match d.get("tran").and_then(|t| t.as_str()).unwrap_or("") {
                        "nvme" => "NVMe".to_string(),
                        "sata" => "SATA".to_string(),
                        "usb" => "USB".to_string(),
                        other => other.to_uppercase(),
                    };
                    json!({
                        "model": d.get("model").and_then(|m| m.as_str()).map(str::trim),
                        "bytes": bytes,
                        "media": if rota { "HDD" } else { "SSD" },
                        "bus": bus,
                    })
                })
                .collect()
        })
        .unwrap_or_default()
}

pub fn normalize_linux(i: &LinuxInputs) -> Value {
    let threads = i.cpuinfo.lines().filter(|l| l.starts_with("processor")).count();
    let cores = field(i.cpuinfo, "cpu cores").and_then(|c| c.parse::<u32>().ok());
    let total_kb = field(i.meminfo, "MemTotal").and_then(|m| m.split_whitespace().next()?.parse::<u64>().ok());
    let get = |k: &str| i.dmi.get(k).map(|s| s.trim().to_string());
    json!({
        "platform": "linux",
        "os": i.os,
        "cpu": { "name": field(i.cpuinfo, "model name"), "cores": cores, "threads": threads },
        "board": { "vendor": get("board_vendor"), "product": get("board_name") },
        "system": {
            "vendor": get("sys_vendor"),
            "model": get("product_name"),
            "chassis": chassis(i.dmi.get("chassis_type")),
            "totalMemBytes": total_kb.map(|k| k * 1024),
        },
        "memory": { "modules": i.dmidecode.map(parse_dmidecode).unwrap_or_default() },
        "gpus": parse_gpus(i.lspci),
        "disks": parse_disks(i.lsblk),
    })
}
