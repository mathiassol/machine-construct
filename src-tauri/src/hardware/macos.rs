//! macOS hardware normaliser for `system_profiler ... -json`.
use serde_json::{json, Value};

fn first<'a>(v: &'a Value, key: &str) -> Option<&'a Value> {
    v.get(key)?.as_array()?.first()
}

fn mem_bytes(s: &str) -> Option<u64> {
    let mut p = s.split_whitespace();
    let n: u64 = p.next()?.parse().ok()?;
    Some(match p.next()? {
        "TB" => n * 1024 * 1024 * 1024 * 1024,
        "GB" => n * 1024 * 1024 * 1024,
        "MB" => n * 1024 * 1024,
        _ => return None,
    })
}

fn drives(v: &Value, key: &str, bus: &str) -> Vec<Value> {
    v.get(key)
        .and_then(|a| a.as_array())
        .into_iter()
        .flatten()
        .flat_map(|ctrl| ctrl.get("_items").and_then(|i| i.as_array()).cloned().unwrap_or_default())
        .map(|d| {
            json!({
                "model": d.get("device_model").or_else(|| d.get("_name")).and_then(|m| m.as_str()).map(str::trim),
                "bytes": d.get("size_in_bytes").and_then(|b| b.as_u64()),
                "media": if d.get("spsata_medium_type").and_then(|m| m.as_str()).map_or(false, |m| m.contains("Rotational")) { "HDD" } else { "SSD" },
                "bus": bus,
            })
        })
        .collect()
}

pub fn normalize_macos(sp: &Value) -> Value {
    let hw = first(sp, "SPHardwareDataType").cloned().unwrap_or(json!({}));
    let chip = hw.get("chip_type").and_then(|c| c.as_str());
    let cpu_name = chip.map(String::from).or_else(|| hw.get("cpu_type").and_then(|c| c.as_str()).map(String::from));
    let cores = match hw.get("number_processors") {
        Some(Value::String(s)) => s.trim_start_matches("proc ").split(':').next().and_then(|n| n.parse::<u32>().ok()),
        Some(Value::Number(n)) => n.as_u64().map(|n| n as u32),
        _ => None,
    };
    let machine = hw.get("machine_name").and_then(|m| m.as_str()).unwrap_or("Mac");
    let apple = chip.map_or(false, |c| c.starts_with("Apple"));
    let gpus: Vec<Value> = sp
        .get("SPDisplaysDataType")
        .and_then(|d| d.as_array())
        .into_iter()
        .flatten()
        .filter_map(|g| g.get("sppci_model").and_then(|m| m.as_str()))
        .map(|name| json!({ "name": name, "integrated": name.starts_with("Apple") || name.contains("Intel") }))
        .collect();
    let mem = first(sp, "SPMemoryDataType");
    let modules: Vec<Value> = mem
        .and_then(|m| m.get("_items"))
        .and_then(|i| i.as_array())
        .map(|items| {
            items
                .iter()
                .filter_map(|d| {
                    let bytes = mem_bytes(d.get("dimm_size")?.as_str()?)?;
                    Some(json!({
                        "vendor": d.get("dimm_manufacturer"),
                        "part": d.get("dimm_part_number"),
                        "bytes": bytes,
                        "speed": d.get("dimm_speed").and_then(|s| s.as_str()?.split_whitespace().next()?.parse::<u32>().ok()),
                        "type": d.get("dimm_type"),
                        "formFactor": "SODIMM",
                    }))
                })
                .collect()
        })
        .unwrap_or_default();
    let mut disks = drives(sp, "SPNVMeDataType", "NVMe");
    disks.extend(drives(sp, "SPSerialATADataType", "SATA"));
    let mut notes = vec![];
    if apple {
        notes.push("Apple silicon Macs have memory and storage built in, so parts can't be upgraded one by one.");
    }
    json!({
        "platform": "macos",
        "os": "macOS",
        "cpu": { "name": cpu_name, "cores": cores },
        "board": {},
        "system": {
            "vendor": "Apple",
            "model": format!("{machine} ({})", hw.get("machine_model").and_then(|m| m.as_str()).unwrap_or("")),
            "chassis": if machine.contains("Book") { "laptop" } else { "desktop" },
            "totalMemBytes": hw.get("physical_memory").and_then(|m| mem_bytes(m.as_str()?)),
        },
        "memory": { "modules": modules },
        "gpus": gpus,
        "disks": disks,
        "notes": notes,
    })
}
