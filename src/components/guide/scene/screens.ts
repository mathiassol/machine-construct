// Monitor screens drawn on a canvas: POST, BIOS, OS installer and desktop, tinted per operating system.
import type { Screen } from "@/domain/guide";

export interface ScreenInfo {
  os: string;
  cpu: string;
  memory: string;
  gpu: string;
  drives: string[];
}

const OS_THEME: Record<string, { bg: [string, string]; accent: string; name: string }> = {
  "Windows 11": { bg: ["#0b3d91", "#4fa3ff"], accent: "#0a64d8", name: "Windows 11" },
  Ubuntu: { bg: ["#2c001e", "#77216f"], accent: "#e95420", name: "Ubuntu" },
  Fedora: { bg: ["#0b2a55", "#3c6eb4"], accent: "#51a2da", name: "Fedora" },
  "Linux Mint": { bg: ["#1f3b1f", "#6aa84f"], accent: "#87cf3e", name: "Linux Mint" },
  Bazzite: { bg: ["#1a1033", "#6a3fc1"], accent: "#a77bff", name: "Bazzite" },
  "Proxmox VE": { bg: ["#121417", "#3a3f46"], accent: "#e57000", name: "Proxmox VE" },
  "TrueNAS SCALE": { bg: ["#0b1e33", "#1f5c99"], accent: "#0095d5", name: "TrueNAS SCALE" },
  Unraid: { bg: ["#1a1a1a", "#3d2a1a"], accent: "#f15a2c", name: "Unraid" },
};
const theme = (os: string) => OS_THEME[os] ?? { bg: ["#15171c", "#2f3540"], accent: "#8b6cff", name: os === "keep" ? "Your system" : "Operating system" };

const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

export function drawScreen(canvas: HTMLCanvasElement, screen: Screen, info: ScreenInfo) {
  const W = canvas.width;
  const H = canvas.height;
  const g = canvas.getContext("2d")!;
  const font = (px: number, weight = 400, mono = false) => `${weight} ${px}px ${mono ? "ui-monospace, Consolas, monospace" : "'Segoe UI', system-ui, sans-serif"}`;
  g.textBaseline = "top";
  g.fillStyle = "#000";
  g.fillRect(0, 0, W, H);
  if (screen === "off") return;
  const t = theme(info.os);

  if (screen === "post") {
    g.fillStyle = "#e6e6e6";
    g.font = font(22, 400, true);
    ["UEFI firmware — power-on self test", "", `CPU   ${clip(info.cpu, 52)}`, `RAM   ${info.memory}`, `GPU   ${clip(info.gpu, 52)}`, ...info.drives.slice(0, 3).map((d) => `DISK  ${clip(d, 52)}`)].forEach((l, i) => g.fillText(l, 48, 48 + i * 32));
    g.fillStyle = "#9aa0a6";
    g.font = font(24, 500);
    g.textAlign = "center";
    g.fillText("Press DEL or F2 to enter setup", W / 2, H - 80);
    g.textAlign = "left";
    return;
  }

  if (screen === "bios") {
    g.fillStyle = "#0f1720";
    g.fillRect(0, 0, W, H);
    g.fillStyle = "#16212d";
    g.fillRect(0, 0, W, 64);
    g.fillStyle = "#e8eef5";
    g.font = font(26, 600);
    g.fillText("UEFI SETUP", 32, 18);
    g.fillStyle = "#7fb2e5";
    g.font = font(18, 500);
    g.fillText("EZ Mode   |   F7 Advanced", W - 300, 24);
    const card = (x: number, y: number, w: number, h: number, title: string, lines: string[]) => {
      g.fillStyle = "#18232f";
      g.fillRect(x, y, w, h);
      g.fillStyle = "#7fb2e5";
      g.font = font(16, 600);
      g.fillText(title.toUpperCase(), x + 18, y + 14);
      g.fillStyle = "#dbe5ef";
      g.font = font(19, 400);
      lines.forEach((l, i) => g.fillText(clip(l, Math.floor(w / 10.5)), x + 18, y + 46 + i * 28));
    };
    card(32, 88, 470, 150, "Processor", [info.cpu, "Temperature 34 °C", "Voltage 1.12 V"]);
    card(522, 88, 470, 150, "Memory", [info.memory, "Profile: EXPO / XMP  ●  Enabled", "Dual channel"]);
    card(32, 258, 470, 150, "Storage", info.drives.length ? info.drives.slice(0, 3) : ["No drives found"]);
    card(522, 258, 470, 150, "Boot priority", ["1. USB installer", "2. " + clip(info.drives[0] ?? "Internal drive", 34), "Resizable BAR  ●  On"]);
    g.fillStyle = "#18232f";
    g.fillRect(32, 428, 960, 116);
    g.strokeStyle = "#4da3ff";
    g.lineWidth = 3;
    g.beginPath();
    [[60, 520], [260, 505], [480, 470], [700, 445], [960, 445]].forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
    g.stroke();
    g.fillStyle = "#7fb2e5";
    g.font = font(16, 600);
    g.fillText("FAN CURVE", 50, 440);
    return;
  }

  const grad = g.createLinearGradient(0, 0, W, H);
  grad.addColorStop(0, t.bg[0]);
  grad.addColorStop(1, t.bg[1]);
  g.fillStyle = grad;
  g.fillRect(0, 0, W, H);

  if (screen === "installer") {
    const x = 212;
    const y = 120;
    g.fillStyle = "rgba(255,255,255,0.96)";
    g.fillRect(x, y, 600, 330);
    g.fillStyle = t.accent;
    g.fillRect(x, y, 600, 6);
    g.fillStyle = "#1b1d22";
    g.font = font(30, 600);
    g.fillText(`Installing ${t.name}`, x + 36, y + 40);
    g.fillStyle = "#5b6068";
    g.font = font(19);
    ["Copying files", "Getting ready", "Installing features", "Finishing up"].forEach((l, i) => {
      g.fillStyle = i < 2 ? "#1b1d22" : "#8b9099";
      g.fillText(`${i < 2 ? "✓" : "•"}  ${l}`, x + 36, y + 104 + i * 34);
    });
    g.fillStyle = "#e3e5e8";
    g.fillRect(x + 36, y + 262, 528, 12);
    g.fillStyle = t.accent;
    g.fillRect(x + 36, y + 262, 528 * 0.58, 12);
    g.fillStyle = "#5b6068";
    g.font = font(16);
    g.fillText("58% — your computer will restart a few times", x + 36, y + 288);
    return;
  }

  // Desktop with a system information window that names the actual parts.
  const bar = info.os.startsWith("Windows");
  g.fillStyle = "rgba(10,12,16,0.55)";
  if (bar) g.fillRect(0, H - 48, W, 48);
  else g.fillRect(0, 0, W, 34);
  g.fillStyle = "rgba(255,255,255,0.9)";
  g.font = font(16, 500);
  g.fillText(t.name, bar ? 24 : 18, bar ? H - 33 : 9);
  const x = 250;
  const y = 120;
  g.fillStyle = "rgba(24,26,31,0.92)";
  g.fillRect(x, y, 524, 300);
  g.fillStyle = "rgba(255,255,255,0.08)";
  g.fillRect(x, y, 524, 40);
  g.fillStyle = "#e8eaed";
  g.font = font(17, 600);
  g.fillText("About this computer", x + 20, y + 11);
  const rows: [string, string][] = [
    ["Processor", info.cpu],
    ["Memory", info.memory],
    ["Graphics", info.gpu],
    ["Storage", info.drives[0] ?? "—"],
    ["System", t.name],
  ];
  rows.forEach(([k, v], i) => {
    g.fillStyle = "#8b9099";
    g.font = font(16);
    g.fillText(k, x + 20, y + 62 + i * 44);
    g.fillStyle = "#e8eaed";
    g.font = font(17, 500);
    g.fillText(clip(v, 40), x + 130, y + 61 + i * 44);
  });
  g.fillStyle = t.accent;
  g.fillRect(x + 20, y + 280, 6, 6);
}
