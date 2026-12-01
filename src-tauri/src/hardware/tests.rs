use super::linux::{normalize_linux, LinuxInputs};
use super::macos::normalize_macos;
use serde_json::json;
use std::collections::HashMap;

const CPUINFO: &str = "processor\t: 0\nmodel name\t: AMD Ryzen 7 7800X3D 8-Core Processor\ncpu cores\t: 8\n\nprocessor\t: 1\nmodel name\t: AMD Ryzen 7 7800X3D 8-Core Processor\ncpu cores\t: 8\n";
const MEMINFO: &str = "MemTotal:       32617468 kB\nMemFree:        1000 kB\n";
const DMIDECODE: &str = "Memory Device\n\tSize: 16 GB\n\tForm Factor: DIMM\n\tType: DDR5\n\tSpeed: 6000 MT/s\n\tManufacturer: Kingston\n\tPart Number: KF560C36-16\n\nMemory Device\n\tSize: No Module Installed\n\tForm Factor: DIMM\n\nMemory Device\n\tSize: 16 GB\n\tForm Factor: DIMM\n\tType: DDR5\n\tSpeed: 6000 MT/s\n\tManufacturer: Kingston\n\tPart Number: KF560C36-16\n";
const LSPCI: &str = "00:01.0 \"Host bridge [0600]\" \"Advanced Micro Devices, Inc. [AMD] [1022]\" \"Device [14da]\" \"\" \"\"\n01:00.0 \"VGA compatible controller [0300]\" \"NVIDIA Corporation [10de]\" \"AD104 [GeForce RTX 4070] [2786]\" -ra1 \"Micro-Star International Co., Ltd. [MSI] [1462]\" \"Device [5136]\"\n0d:00.0 \"VGA compatible controller [0300]\" \"Advanced Micro Devices, Inc. [AMD/ATI] [1002]\" \"Raphael [164e]\" -rc6 \"Gigabyte Technology Co., Ltd [1458]\" \"Device [d000]\"\n";
const LSBLK: &str = r#"{"blockdevices":[{"name":"nvme0n1","model":"Samsung SSD 990 PRO 2TB","size":2000398934016,"rota":false,"tran":"nvme","type":"disk"},{"name":"sda","model":"ST8000VN004-2M2101","size":8001563222016,"rota":true,"tran":"sata","type":"disk"},{"name":"sdb","model":"USB Flash","size":32000000000,"rota":false,"tran":"usb","type":"disk"}]}"#;

fn dmi() -> HashMap<&'static str, String> {
    HashMap::from([
        ("board_vendor", "ASUSTeK COMPUTER INC.".to_string()),
        ("board_name", "ROG STRIX B650E-F GAMING WIFI".to_string()),
        ("sys_vendor", "ASUS".to_string()),
        ("product_name", "System Product Name".to_string()),
        ("chassis_type", "3".to_string()),
    ])
}

#[test]
fn linux_normalizes_cpu_memory_gpu_and_disks() {
    let v = normalize_linux(&LinuxInputs { cpuinfo: CPUINFO, meminfo: MEMINFO, dmi: dmi(), dmidecode: Some(DMIDECODE), lspci: LSPCI, lsblk: LSBLK, os: Some("Ubuntu 24.04") });
    assert_eq!(v["platform"], "linux");
    assert_eq!(v["cpu"]["name"], "AMD Ryzen 7 7800X3D 8-Core Processor");
    assert_eq!(v["cpu"]["cores"], 8);
    assert_eq!(v["cpu"]["threads"], 2);
    assert_eq!(v["board"]["product"], "ROG STRIX B650E-F GAMING WIFI");
    assert_eq!(v["system"]["chassis"], "desktop");
    assert_eq!(v["system"]["totalMemBytes"], json!(32617468u64 * 1024));
    let mods = v["memory"]["modules"].as_array().unwrap();
    assert_eq!(mods.len(), 2, "empty slots are skipped");
    assert_eq!(mods[0]["part"], "KF560C36-16");
    assert_eq!(mods[0]["type"], "DDR5");
    assert_eq!(mods[0]["speed"], 6000);
    assert_eq!(mods[0]["bytes"], json!(16u64 * 1024 * 1024 * 1024));
    let gpus = v["gpus"].as_array().unwrap();
    assert_eq!(gpus.len(), 2);
    assert_eq!(gpus[0]["name"], "NVIDIA GeForce RTX 4070");
    assert!(gpus[0]["pnp"].as_str().unwrap().contains("SUBSYS_00001462"));
    let disks = v["disks"].as_array().unwrap();
    assert_eq!(disks.len(), 3);
    assert_eq!(disks[0]["bus"], "NVMe");
    assert_eq!(disks[1]["media"], "HDD");
    assert_eq!(disks[2]["bus"], "USB");
}

#[test]
fn linux_without_root_still_reports_total_memory() {
    let v = normalize_linux(&LinuxInputs { cpuinfo: CPUINFO, meminfo: MEMINFO, dmi: HashMap::from([("chassis_type", "10".to_string())]), dmidecode: None, lspci: "", lsblk: "{}", os: None });
    assert_eq!(v["memory"]["modules"].as_array().unwrap().len(), 0);
    assert_eq!(v["system"]["chassis"], "laptop");
}

#[test]
fn macos_normalizes_system_profiler() {
    let sp = json!({
        "SPHardwareDataType": [{ "chip_type": "Apple M2 Pro", "machine_name": "MacBook Pro", "machine_model": "Mac14,9", "physical_memory": "16 GB", "number_processors": "proc 10:6:4" }],
        "SPDisplaysDataType": [{ "sppci_model": "Apple M2 Pro" }],
        "SPNVMeDataType": [{ "_items": [{ "device_model": "APPLE SSD AP0512Z", "size_in_bytes": 500277790720u64 }] }],
        "SPMemoryDataType": [{ "dimm_type": "LPDDR5" }]
    });
    let v = normalize_macos(&sp);
    assert_eq!(v["platform"], "macos");
    assert_eq!(v["cpu"]["name"], "Apple M2 Pro");
    assert_eq!(v["cpu"]["cores"], 10);
    assert_eq!(v["system"]["chassis"], "laptop");
    assert_eq!(v["system"]["totalMemBytes"], json!(16u64 * 1024 * 1024 * 1024));
    assert_eq!(v["disks"][0]["model"], "APPLE SSD AP0512Z");
    assert!(v["notes"][0].as_str().unwrap().contains("Apple"));
}

#[test]
#[ignore]
fn live_detect_prints_this_machine() {
    let v = super::collect_for_test().expect("detect");
    println!("{}", serde_json::to_string_pretty(&v).unwrap());
    assert!(v.get("platform").is_some());
}
