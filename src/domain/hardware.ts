import { gpuPowerFromName, normalizeSocket } from "./specs";
import type { BuildKind, NormalizedSpecs, ProductSummary, Slot } from "./types";

/** Common shape every platform collector (Rust) emits. Every field is optional: detection is best-effort. */
export interface RawHardware {
  platform: "windows" | "linux" | "macos";
  os?: string;
  cpu?: { name?: string; cores?: number; threads?: number; maxMhz?: number; socket?: string };
  board?: { vendor?: string; product?: string };
  system?: { vendor?: string; model?: string; chassis?: "desktop" | "laptop" | "server" | "other"; totalMemBytes?: number };
  memory?: { slots?: number; modules?: { vendor?: string; part?: string; bytes?: number; speed?: number; type?: string; formFactor?: string }[] };
  gpus?: { name?: string; pnp?: string; vramBytes?: number; integrated?: boolean }[];
  disks?: { model?: string; bytes?: number; media?: string; bus?: string }[];
  notes?: string[];
}

export interface ImportItem {
  key: string;
  slot: Slot;
  /** What we call it in the review list. */
  label: string;
  /** Extra detected detail, e.g. "2×16 GB DDR5-6000". */
  detail?: string;
  /** Catalog searches to try, best first. Empty = can't be matched, keep as a named part. */
  queries: string[];
  specs: NormalizedSpecs;
  quantity: number;
  /** Known maker (e.g. graphics card brand): a match from another maker is only a "check". */
  brand?: string;
}

export interface ImportPlan {
  name: string;
  items: ImportItem[];
  missing: Slot[];
  suggestedKind: BuildKind;
  laptop: boolean;
  notes: string[];
}

const GiB = 1024 ** 3;

const BRANDS: [RegExp, string][] = [
  [/gigabyte/i, "Gigabyte"],
  [/asustek|^asus/i, "Asus"],
  [/micro-?star|^msi/i, "MSI"],
  [/asrock/i, "ASRock"],
  [/biostar/i, "Biostar"],
  [/supermicro|super micro/i, "Supermicro"],
  [/evga/i, "EVGA"],
  [/nzxt/i, "NZXT"],
  [/dell/i, "Dell"],
  [/lenovo/i, "Lenovo"],
  [/hewlett|^hp\b/i, "HP"],
  [/apple/i, "Apple"],
  [/intel/i, "Intel"],
];

export function shortBrand(vendor?: string): string | undefined {
  if (!vendor) return undefined;
  const hit = BRANDS.find(([re]) => re.test(vendor));
  if (hit) return hit[1];
  const first = vendor.replace(/[,.]?\s*(inc|ltd|co|corp|corporation|technology|computer)\b.*$/i, "").trim();
  return first ? first[0].toUpperCase() + first.slice(1).toLowerCase() : undefined;
}

/** PCI subsystem vendor ids of graphics card makers. */
const SUBSYS_BRAND: Record<string, string> = {
  "1043": "Asus",
  "1462": "MSI",
  "1458": "Gigabyte",
  "3842": "EVGA",
  "19DA": "Zotac",
  "1569": "Palit",
  "1682": "XFX",
  "1DA2": "Sapphire",
  "148C": "PowerColor",
  "1849": "ASRock",
  "196E": "PNY",
  "1B4C": "KFA2",
  "7377": "Colorful",
  "10B0": "Gainward",
  "174B": "Sapphire",
  "1ACC": "Point of View",
};

function cardMaker(pnp?: string): string | undefined {
  const m = pnp?.match(/SUBSYS_[0-9A-F]{4}([0-9A-F]{4})/i);
  return m ? SUBSYS_BRAND[m[1].toUpperCase()] : undefined;
}

export function cleanCpuName(name: string): string {
  return name
    .replace(/\(R\)|\(TM\)|®|™/gi, "")
    .replace(/\b\d+(st|nd|rd|th) Gen\b/i, "")
    .replace(/\bCPU\b.*$/i, "")
    .replace(/\b\d+-Core Processor\b/i, "")
    .replace(/\bProcessor\b/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

const VIRTUAL_GPU = /parsec|virtual|basic display|basic render|remote|vmware|virtualbox|citrix|splashtop|meta |dummy|hyper-v|idd/i;
const INTEGRATED_GPU = /^(amd )?radeon(\(tm\))? graphics$|radeon\(tm\) graphics|radeon vega \d+ graphics|intel.*(uhd|iris|hd) graphics|intel\(r\) graphics|^intel graphics|apple m\d/i;

const SIZES_GB = [120, 128, 240, 250, 256, 480, 500, 512, 960, 1000, 2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000];
function driveGB(bytes?: number): number | undefined {
  if (!bytes) return undefined;
  const gb = bytes / 1e9;
  const near = SIZES_GB.reduce((best, s) => (Math.abs(gb - s) < Math.abs(gb - best) ? s : best), SIZES_GB[0]);
  return Math.abs(gb - near) / near < 0.08 ? near : Math.round(gb);
}
const RAM_SIZES = [2, 4, 6, 8, 12, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384, 512, 768, 1024];
function ramGB(bytes?: number): number | undefined {
  if (!bytes) return undefined;
  const g = bytes / GiB;
  return RAM_SIZES.reduce((best, s) => (Math.abs(s - g) < Math.abs(best - g) ? s : best), RAM_SIZES[0]);
}
const titleCase = (s: string) => (s === s.toUpperCase() && s.length > 3 ? s[0] + s.slice(1).toLowerCase() : s);
const hasValue = (s?: string) => !!s && !/to be filled|system product name|default string|not applicable|^none$|^\s*$/i.test(s);

export function planImport(raw: RawHardware): ImportPlan {
  const items: ImportItem[] = [];
  const notes: string[] = [...(raw.notes ?? [])];

  // CPU
  if (raw.cpu?.name) {
    const name = cleanCpuName(raw.cpu.name);
    const socket = raw.cpu.socket && /am\d|lga|sp\d|str|tr4|fm\d|\d{4}/i.test(raw.cpu.socket) ? normalizeSocket(raw.cpu.socket) : undefined;
    items.push({
      key: "cpu",
      slot: "cpu",
      label: name,
      detail: [raw.cpu.cores && `${raw.cpu.cores} cores`, raw.cpu.threads && `${raw.cpu.threads} threads`].filter(Boolean).join(", ") || undefined,
      queries: [name],
      specs: Object.fromEntries(Object.entries({ cores: raw.cpu.cores, threads: raw.cpu.threads, socket }).filter(([, v]) => v !== undefined)),
      quantity: 1,
    });
  }

  // Motherboard
  if (hasValue(raw.board?.product)) {
    const brand = shortBrand(raw.board!.vendor);
    const product = raw.board!.product!.trim();
    const label = brand && !product.toLowerCase().startsWith(brand.toLowerCase()) ? `${brand} ${product}` : product;
    items.push({ key: "motherboard", slot: "motherboard", label, queries: [label, product], specs: {}, quantity: 1 });
  }

  // Memory: identical sticks form one kit.
  const modules = raw.memory?.modules ?? [];
  if (modules.length) {
    const groups = new Map<string, typeof modules>();
    for (const m of modules) {
      const k = m.part?.trim() || `${m.vendor}|${m.bytes}|${m.speed}`;
      groups.set(k, [...(groups.get(k) ?? []), m]);
    }
    let i = 0;
    for (const [, g] of groups) {
      const m = g[0];
      const per = ramGB(m.bytes);
      const type = m.type?.toUpperCase();
      const vendor = m.vendor ? titleCase(m.vendor.trim()) : undefined;
      const part = m.part?.trim();
      const detail = [per && `${g.length}×${per} GB`, type && m.speed ? `${type}-${m.speed}` : type].filter(Boolean).join(" ");
      items.push({
        key: `memory-${i++}`,
        slot: "memory",
        label: part ? `${vendor ?? ""} ${part}`.trim() : `${per ? per * g.length : "?"} GB ${type ?? "RAM"}`,
        detail,
        queries: [part, vendor && type && per ? `${vendor} ${type} ${m.speed ?? ""} ${per * g.length}GB`.replace(/\s+/g, " ") : undefined].filter((q): q is string => !!q && q.length > 3),
        specs: Object.fromEntries(
          Object.entries({ memoryType: type, capacityGB: per ? per * g.length : undefined, modules: g.length, speedMTs: m.speed }).filter(([, v]) => v !== undefined),
        ),
        quantity: 1,
      });
    }
  } else if (raw.system?.totalMemBytes) {
    const total = ramGB(raw.system.totalMemBytes);
    items.push({ key: "memory-0", slot: "memory", label: `${total} GB RAM`, detail: "Module details unavailable", queries: [], specs: { capacityGB: total }, quantity: 1 });
  }

  // Graphics: discrete cards only.
  const gpus = (raw.gpus ?? []).filter((g) => g.name && !VIRTUAL_GPU.test(g.name) && (!g.pnp || /^PCI\\/i.test(g.pnp)));
  const discrete = gpus.filter((g) => !g.integrated && !INTEGRATED_GPU.test(g.name!.trim()));
  discrete.forEach((g, i) => {
    const chip = g.name!.replace(/\(R\)|\(TM\)/gi, "").replace(/^(NVIDIA|AMD|Intel)\s+/i, "").replace(/\s+/g, " ").trim();
    const maker = cardMaker(g.pnp);
    const tdpW = gpuPowerFromName(chip);
    items.push({
      key: `gpu-${i}`,
      slot: "gpu",
      label: maker ? `${maker} ${chip}` : chip,
      queries: maker ? [`${maker} ${chip}`, chip] : [chip],
      specs: tdpW ? { tdpW } : {},
      quantity: 1,
      brand: maker,
    });
  });
  if (!discrete.length && gpus.length) notes.push("Uses the processor's built-in graphics.");

  // Storage (internal drives only).
  (raw.disks ?? [])
    .filter((d) => d.model && !/usb|sd|mmc|virtual/i.test(d.bus ?? "") && !/virtual disk|vmware|qemu|vbox|msft virtual/i.test(d.model))
    .forEach((d, i) => {
      const nvme = /nvme/i.test(d.bus ?? "") || /nvme/i.test(d.model ?? "");
      const hdd = /hdd/i.test(d.media ?? "");
      const capacityGB = driveGB(d.bytes);
      items.push({
        key: `storage-${i}`,
        slot: "storage",
        label: d.model!.trim(),
        detail: [capacityGB && (capacityGB >= 1000 ? `${capacityGB / 1000} TB` : `${capacityGB} GB`), nvme ? "NVMe" : hdd ? "HDD" : /ssd/i.test(d.media ?? "") ? "SATA SSD" : undefined].filter(Boolean).join(" "),
        queries: [d.model!.trim()],
        specs: Object.fromEntries(
          Object.entries({ capacityGB, nvme: nvme || undefined, driveForm: nvme ? "m2" : hdd ? "3.5" : /ssd/i.test(d.media ?? "") ? "2.5" : undefined }).filter(([, v]) => v !== undefined),
        ) as NormalizedSpecs,
        quantity: 1,
      });
    });

  const laptop = raw.system?.chassis === "laptop";
  if (laptop) notes.push("This is a laptop: usually only memory and storage can be upgraded.");
  const sysModel = raw.system?.model?.trim();
  const prebuilt = hasValue(sysModel) && sysModel !== raw.board?.product?.trim();
  const name = prebuilt ? `${shortBrand(raw.system?.vendor) ?? ""} ${sysModel}`.trim() : hasValue(raw.board?.product) ? `This PC (${raw.board!.product!.trim()})` : "This PC";

  const cores = raw.cpu?.cores ?? 0;
  const suggestedKind: BuildKind = discrete.length ? "gaming" : cores >= 16 ? "workstation" : "office";

  return { name, items, missing: laptop ? [] : ["cooler", "case", "psu"], suggestedKind, laptop, notes };
}

// ---------- catalog matching ----------

const tokens = (s: string) => s.toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
const compact = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** Share of the query's tokens found in the product name (adjacent name tokens may join, e.g. "wifi 7"). */
export function scoreMatch(query: string, name: string): number {
  const q = compact(query);
  // Part numbers (letters + digits, long) anywhere in the name are decisive.
  if (q.length >= 8 && /[a-z]/.test(q) && /\d/.test(q) && !/\s/.test(query.trim()) && compact(name).includes(q)) return 1;
  const qt = tokens(query);
  if (!qt.length) return 0;
  const nt = tokens(name);
  const set = new Set(nt);
  for (let i = 0; i < nt.length - 1; i++) set.add(nt[i] + nt[i + 1]);
  return qt.filter((t) => set.has(t)).length / qt.length;
}

export type MatchConfidence = "matched" | "check" | "none";

export function pickBest(query: string, results: ProductSummary[], brand?: string): { product: ProductSummary; score: number; confidence: MatchConfidence } | null {
  let best: { product: ProductSummary; score: number } | null = null;
  for (const r of results) {
    const score = scoreMatch(query, r.name);
    // Prefer higher score, then products that have a price.
    if (!best || score > best.score || (score === best.score && best.product.price == null && r.price != null)) best = { product: r, score };
  }
  if (!best || best.score < 0.6) return null;
  const sameMaker = !brand || best.product.name.toLowerCase().includes(brand.toLowerCase());
  return { ...best, confidence: best.score >= 0.95 && sameMaker ? "matched" : "check" };
}
