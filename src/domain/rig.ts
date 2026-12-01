// Physical layout of a build for the 3D guide: real-world dimensions (mm) from specs and form-factor
// standards, where every part mounts, and the clearances that result. Pure data, no rendering.
import type { Build, BuildPart, FormFactor, PartLook, Slot } from "./types";

export type ModelKind = "case" | "panel" | "board" | "cpu" | "cooler" | "pump" | "radiator" | "ram" | "m2" | "ssd" | "hdd" | "gpu" | "psu" | "fan" | "card";
export type Vec3 = [number, number, number];

export interface ResolvedLook {
  color: string;
  accent: string;
  rgb: string | null;
  finish: NonNullable<PartLook["finish"]>;
  fans: number;
  panel: NonNullable<PartLook["panel"]>;
}

export interface RigItem {
  key: string;
  /** Part uid this item belongs to (several items can share one part: RAM sticks, fan packs, AIO pump + radiator). */
  partUid: string;
  slot: Slot;
  kind: ModelKind;
  name: string;
  /** Size along the model's local x, y, z axes (mm). */
  size: Vec3;
  look: ResolvedLook;
  owned: boolean;
  /** Stand-in for a part being replaced in an upgrade (not in the parts list). */
  ghost?: boolean;
  parent: "world" | "case" | "board";
  /** Position (mm) and rotation (radians, XYZ) in the parent frame when mounted. */
  mount: { pos: Vec3; rot?: Vec3 };
  extra?: { towers?: number; wattage?: number; radiatorFans?: number; label?: string; sfx?: boolean };
}

export interface BoardLayout {
  ff: FormFactor;
  w: number;
  h: number;
  socket: { u: number; v: number; size: number };
  dimm: { u: number[]; v0: number; len: number };
  pcie: number[];
  m2: { u: number; v: number }[];
  atx24: { u: number; v: number };
}

export interface CaseDims {
  d: number;
  h: number;
  w: number;
  shroud: number;
}

export interface Rig {
  case: CaseDims;
  board: BoardLayout;
  /** Board top-left corner in the case frame. */
  boardAt: Vec3;
  items: RigItem[];
  /** Dimensions that came from defaults instead of the part's specs. */
  assumed: string[];
  clearances: { label: string; mm: number }[];
}

const BOARDS: Record<"E-ATX" | "ATX" | "mATX" | "ITX", Omit<BoardLayout, "ff">> = {
  "E-ATX": { w: 330, h: 305, socket: { u: 135, v: 88, size: 76 }, dimm: { u: [195, 205, 215, 225], v0: 18, len: 133 }, pcie: [152, 213, 254], m2: [{ u: 60, v: 125 }, { u: 110, v: 196 }], atx24: { u: 312, v: 110 } },
  ATX: { w: 244, h: 305, socket: { u: 112, v: 88, size: 76 }, dimm: { u: [168, 178, 188, 198], v0: 18, len: 133 }, pcie: [152, 213, 254], m2: [{ u: 52, v: 125 }, { u: 96, v: 196 }], atx24: { u: 230, v: 110 } },
  mATX: { w: 244, h: 244, socket: { u: 112, v: 85, size: 76 }, dimm: { u: [168, 178, 188, 198], v0: 16, len: 133 }, pcie: [150, 210], m2: [{ u: 52, v: 124 }, { u: 96, v: 190 }], atx24: { u: 230, v: 108 } },
  ITX: { w: 170, h: 170, socket: { u: 72, v: 70, size: 72 }, dimm: { u: [142, 154], v0: 14, len: 133 }, pcie: [155], m2: [{ u: 24, v: 122 }], atx24: { u: 162, v: 70 } },
};

export const SLOT_NAMES: Record<Slot, string> = {
  cpu: "processor",
  motherboard: "motherboard",
  memory: "memory",
  gpu: "graphics card",
  storage: "drive",
  cooler: "CPU cooler",
  case: "case",
  psu: "power supply",
  fans: "fans",
  network: "network card",
  other: "add-in card",
};

const first = (b: Build, slot: Slot) => b.parts.find((p) => p.slot === slot);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const hex = (s: string | undefined | null) => (s && /^#[0-9a-f]{6}$/i.test(s) ? s : undefined);

export function boardFormFactor(build: Build): BoardLayout["ff"] {
  const ff = first(build, "motherboard")?.specs.formFactor;
  if (ff === "ITX" || ff === "mATX" || ff === "ATX" || ff === "E-ATX") return ff;
  if (ff === "SSI-EEB" || ff === "SSI-CEB") return "E-ATX";
  const supported = first(build, "case")?.specs.supportedFormFactors;
  if (supported?.length && !supported.includes("ATX")) return supported.includes("mATX") ? "mATX" : "ITX";
  return "ATX";
}

export function boardLayout(build: Build): BoardLayout {
  const ff = boardFormFactor(build) as keyof typeof BOARDS;
  return { ff, ...BOARDS[ff] };
}

export function caseDims(build: Build, board = boardLayout(build)): CaseDims {
  const s = first(build, "case")?.specs ?? {};
  const gpuLen = s.maxGpuLengthMm ?? (board.ff === "ITX" ? 300 : 380);
  const cooler = s.maxCoolerHeightMm ?? (board.ff === "ITX" ? 70 : 165);
  const small = board.ff === "ITX" && !s.supportedFormFactors?.includes("ATX");
  const d = s.caseDepthMm ?? clamp(Math.max(board.w + 160, gpuLen + 55), small ? 300 : 380, 600);
  const h = s.caseHeightMm ?? clamp(board.h + 175, small ? 300 : 400, 600);
  const w = s.caseWidthMm ?? clamp(cooler + 62, small ? 150 : 190, 280);
  return { d, h, w, shroud: small ? 0 : 108 };
}

export function partLook(part: Pick<BuildPart, "name" | "slot" | "look"> | null, kind: ModelKind): ResolvedLook {
  const name = part?.name ?? "";
  const white = /\b(white|hvit|snow|frost|arctic white)\b/i.test(name);
  const rgbName = /\b(a?rgb)\b/i.test(name);
  const base: Record<ModelKind, Partial<ResolvedLook>> = {
    case: { color: white ? "#e9eaec" : "#232429", accent: white ? "#d9dbdf" : "#30333a", panel: "glass" },
    panel: { color: "#9fb3c8" },
    board: { color: white ? "#d8dadd" : "#24272d", accent: white ? "#c4c7cc" : "#555a63" },
    cpu: { color: "#c9ced5", accent: "#1f6b3a" },
    cooler: { color: white ? "#eceef0" : "#c7cbd1", accent: white ? "#f4f5f6" : "#202226", fans: 1 },
    pump: { color: white ? "#eceef0" : "#1d1f24", accent: "#3a3d44" },
    radiator: { color: white ? "#e9eaec" : "#1a1b1f", accent: "#2a2c31" },
    ram: { color: white ? "#e6e7ea" : "#24262c", accent: white ? "#cfd2d6" : "#4a4e57" },
    m2: { color: "#1f4d33", accent: "#2b2e34" },
    ssd: { color: "#2b2e34", accent: "#5b6068" },
    hdd: { color: "#b9bec5", accent: "#2b2e34" },
    gpu: { color: white ? "#e7e8eb" : "#2b2d32", accent: white ? "#cfd2d6" : "#8b9099", fans: 3 },
    psu: { color: white ? "#e7e8eb" : "#25272b", accent: "#2b2d33" },
    fan: { color: white ? "#eceef0" : "#1d1f23", accent: white ? "#ffffff" : "#2c2f35" },
    card: { color: "#1d5135", accent: "#b8bcc2" },
  };
  const d = base[kind];
  const look = part?.look ?? {};
  const rgbDefault = rgbName ? "#8b6cff" : null;
  return {
    color: hex(look.color) ?? d.color ?? "#222428",
    accent: hex(look.accent) ?? d.accent ?? "#3a3d44",
    rgb: look.rgb === null ? null : hex(look.rgb) ?? rgbDefault,
    finish: look.finish ?? (kind === "hdd" || kind === "cpu" ? "metal" : "satin"),
    fans: clamp(Math.round(look.fans ?? d.fans ?? 1), 0, 4),
    panel: look.panel ?? d.panel ?? "glass",
  };
}

function storageKind(p: BuildPart): "m2" | "ssd" | "hdd" {
  const s = p.specs;
  if (s.driveForm === "m2" || s.nvme) return "m2";
  if (s.driveForm === "3.5") return "hdd";
  if (s.driveForm === "2.5") return "ssd";
  if (/m\.2|nvme|pcie/i.test(p.name)) return "m2";
  if (/\bhdd\b|harddisk|\d{4}\s*rpm|ironwolf|wd red|exos|barracuda|ultrastar|toshiba n300/i.test(p.name) || s.rpm) return "hdd";
  return "ssd";
}

function fanCount(p: BuildPart): number {
  const m = p.name.match(/(\d)\s*(?:-|\s)?(?:pk|pack|stk|pcs|x\s*1[24]0)/i);
  return clamp((m ? Number(m[1]) : 1) * p.quantity, 1, 7);
}

function isAio(p: BuildPart): boolean {
  if (p.specs.coolerType) return p.specs.coolerType === "aio";
  return !!p.specs.radiatorMm || /\b(aio|liquid|vannkj|water|360|280|240)\b/i.test(p.name);
}

const GHOST_SLOTS: Slot[] = ["cpu", "motherboard", "memory", "gpu", "cooler", "psu"];

/** Lay out every part of the build in 3D. `mode` decides whether replaced parts get an "old part" stand-in. */
export function buildRig(build: Build, mode: "new" | "upgrade" = "new"): Rig {
  const board = boardLayout(build);
  const cd = caseDims(build, board);
  const boardAt: Vec3 = [20, cd.h - 25, 12];
  const items: RigItem[] = [];
  const assumed: string[] = [];
  const clearances: Rig["clearances"] = [];
  const push = (it: RigItem) => items.push(it);

  const casePart = first(build, "case");
  push({ key: "case", partUid: casePart?.uid ?? "ghost:case", slot: "case", kind: "case", name: casePart?.name ?? "Case", size: [cd.d, cd.h, cd.w], look: partLook(casePart ?? null, "case"), owned: !!casePart?.owned, ghost: !casePart, parent: "world", mount: { pos: [0, 0, 0] } });
  push({ key: "panel", partUid: casePart?.uid ?? "ghost:case", slot: "case", kind: "panel", name: "Side panel", size: [cd.d, cd.h, 4], look: partLook(casePart ?? null, "case"), owned: !!casePart?.owned, ghost: !casePart, parent: "case", mount: { pos: [0, 0, cd.w] } });
  if (!casePart) assumed.push("case size (no case in the build)");
  else if (!casePart.specs.caseHeightMm) assumed.push(`case size estimated as ${cd.d}×${cd.h}×${cd.w} mm (depth×height×width) from its clearances`);

  const mobo = first(build, "motherboard");
  push({ key: "board", partUid: mobo?.uid ?? "ghost:motherboard", slot: "motherboard", kind: "board", name: mobo?.name ?? "Motherboard", size: [board.w, board.h, 2], look: partLook(mobo ?? null, "board"), owned: !!mobo?.owned, ghost: !mobo, parent: "case", mount: { pos: boardAt } });
  if (mobo && !mobo.specs.formFactor) assumed.push(`motherboard form factor (using ${board.ff})`);

  for (const p of build.parts) {
    const base = { partUid: p.uid, slot: p.slot, name: p.name, owned: !!p.owned };
    switch (p.slot) {
      case "cpu":
        push({ ...base, key: `${p.uid}`, kind: "cpu", size: [40, 40, 5], look: partLook(p, "cpu"), parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 2] } });
        break;
      case "cooler": {
        if (isAio(p)) {
          const rad = p.specs.radiatorMm ?? (p.name.match(/\b(120|140|240|280|360|420)\b/) ? Number(p.name.match(/\b(120|140|240|280|360|420)\b/)![1]) : 240);
          if (!p.specs.radiatorMm) assumed.push(`radiator size (using ${rad} mm)`);
          const fanSize = rad % 140 === 0 ? 140 : 120;
          const radLen = Math.min(rad + 38, cd.d - 40);
          push({ ...base, key: `${p.uid}:pump`, kind: "pump", size: [62, 62, 46], look: partLook(p, "pump"), parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 7] } });
          push({ ...base, key: `${p.uid}:rad`, kind: "radiator", size: [radLen, 54, fanSize + 4], look: partLook(p, "radiator"), parent: "case", mount: { pos: [cd.d / 2 + 15, cd.h - 34, cd.w / 2 + 18] }, extra: { radiatorFans: Math.max(1, Math.round(rad / fanSize)) } });
        } else {
          const h = p.specs.heightMm ?? 155;
          if (!p.specs.heightMm) assumed.push("cooler height (using 155 mm)");
          const look = partLook(p, "cooler");
          const towers = /dual|twin|d15|ak620|ak500d|phantom|nh-d|dark rock pro|\bpro 5\b/i.test(p.name) ? 2 : 1;
          push({ ...base, key: p.uid, kind: "cooler", size: [towers === 2 ? 130 : 78, 128, h], look: { ...look, fans: p.look?.fans ?? (towers === 2 ? 2 : 1) }, parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 7] }, extra: { towers } });
          clearances.push({ label: "cooler to side panel", mm: Math.round(cd.w - boardAt[2] - 7 - h - 4) });
        }
        break;
      }
      case "memory": {
        const sticks = clamp((p.specs.modules ?? 2) * p.quantity, 1, board.dimm.u.length);
        const order = sticks === 1 ? [1] : sticks === 2 ? (board.dimm.u.length === 2 ? [0, 1] : [1, 3]) : board.dimm.u.map((_, i) => i).slice(0, sticks);
        const used = new Set(items.filter((i) => i.kind === "ram").map((i) => i.mount.pos[0]));
        order.forEach((slot, i) => {
          let u = board.dimm.u[slot];
          if (used.has(u)) u = board.dimm.u.find((x) => !used.has(x)) ?? u;
          used.add(u);
          push({ ...base, key: `${p.uid}:${i}`, kind: "ram", size: [7, board.dimm.len, 40], look: partLook(p, "ram"), parent: "board", mount: { pos: [u, -(board.dimm.v0 + board.dimm.len / 2), 1] } });
        });
        break;
      }
      case "storage": {
        const kind = storageKind(p);
        for (let i = 0; i < clamp(p.quantity, 1, 4); i++) {
          const n = items.filter((x) => x.kind === kind).length;
          if (kind === "m2") {
            const at = board.m2[n % board.m2.length];
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [80, 22, 3], look: partLook(p, "m2"), parent: "board", mount: { pos: [at.u + 40, -at.v, 1.5] } });
          } else if (kind === "hdd") {
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [147, 26, 101], look: partLook(p, "hdd"), parent: "case", mount: { pos: [cd.d - 172, 8 + n * 32, (cd.w - 101) / 2] } });
          } else {
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [100, 7, 70], look: partLook(p, "ssd"), parent: "case", mount: { pos: [cd.d - 128 - n * 110, (cd.shroud || 10) + 1, cd.w - 88] } });
          }
        }
        break;
      }
      case "gpu": {
        const len = p.specs.lengthMm ?? 300;
        const slots = p.specs.slotsWide ?? (len > 320 ? 3.2 : len > 270 ? 2.7 : 2);
        if (!p.specs.lengthMm) assumed.push("graphics card length (using 300 mm)");
        if (!p.specs.slotsWide) assumed.push(`graphics card thickness (using ${slots} slots)`);
        const n = items.filter((x) => x.kind === "gpu").length;
        const look = partLook(p, "gpu");
        push({ ...base, key: p.uid, kind: "gpu", size: [len, slots * 20.32, 126], look: { ...look, fans: p.look?.fans ?? (len < 230 ? 1 : len < 280 ? 2 : 3) }, parent: "board", mount: { pos: [-18, -board.pcie[Math.min(n, board.pcie.length - 1)] + 4, 10] } });
        const maxLen = first(build, "case")?.specs.maxGpuLengthMm ?? cd.d - 55;
        clearances.push({ label: "graphics card to front", mm: Math.round(maxLen - len) });
        break;
      }
      case "network":
      case "other": {
        const used = items.filter((x) => x.kind === "gpu" || x.kind === "card").length;
        const at = board.pcie[Math.min(used + (items.some((x) => x.kind === "gpu") ? 1 : 0), board.pcie.length - 1)];
        push({ ...base, key: p.uid, kind: "card", size: [125, 18, 68], look: partLook(p, "card"), parent: "board", mount: { pos: [-18, -at + 4, 10] } });
        break;
      }
      case "psu": {
        const sfx = /sfx/i.test(p.specs.psuFormat ?? p.name);
        const size: Vec3 = sfx ? [100, 64, 125] : [160, 86, 150];
        push({ ...base, key: p.uid, kind: "psu", size, look: partLook(p, "psu"), parent: "case", mount: { pos: [8, 6, (cd.w - size[2]) / 2] }, extra: { wattage: p.specs.wattage, sfx } });
        break;
      }
      case "fans": {
        const count = fanCount(p);
        for (let i = 0; i < count; i++) {
          const n = items.filter((x) => x.kind === "fan").length;
          const front = Math.max(1, Math.min(3, Math.floor((cd.h - (cd.shroud || 20) - 30) / 125)));
          let mount: RigItem["mount"];
          if (n < front) mount = { pos: [cd.d - 18, cd.h - 90 - n * 125, cd.w / 2] };
          else if (n === front) mount = { pos: [15, cd.h - 105, cd.w / 2 + 18] };
          else mount = { pos: [cd.d / 2 - 60 + (n - front - 1) * 125, cd.h - 18, cd.w / 2 + 18], rot: [0, 0, Math.PI / 2] };
          push({ ...base, key: `${p.uid}:${i}`, kind: "fan", size: [25, 120, 120], look: partLook(p, "fan"), parent: "case", mount });
        }
        break;
      }
    }
  }

  // Upgrades: show the old part that comes out when only a new one is listed for a single slot.
  if (mode === "upgrade") {
    for (const slot of GHOST_SLOTS) {
      const parts = build.parts.filter((p) => p.slot === slot);
      if (!parts.length || parts.some((p) => p.owned)) continue;
      const proto = items.find((i) => i.slot === slot && !i.ghost);
      if (!proto) continue;
      const grey = { ...proto.look, color: "#5b5f66", accent: "#3f4248", rgb: null };
      if (slot === "motherboard") {
        const b = items.find((i) => i.key === "board")!;
        items.push({ ...b, key: "ghost:board", partUid: `ghost:${slot}`, name: `Old ${SLOT_NAMES[slot]}`, look: grey, ghost: true, owned: true });
      } else {
        for (const it of items.filter((i) => i.slot === slot && !i.ghost && i.partUid !== `ghost:${slot}`)) {
          items.push({ ...it, key: `ghost:${it.key}`, partUid: `ghost:${slot}`, name: `Old ${SLOT_NAMES[slot]}`, look: grey, ghost: true, owned: true });
        }
      }
    }
  }

  return { case: cd, board, boardAt, items, assumed, clearances };
}

/** Plain-language report for the assistant: dimensions used, clearances and guesses to fix. */
export function rigReport(build: Build): string {
  const rig = buildRig(build);
  const c = rig.case;
  const lines = [
    `case: ${c.d} mm deep × ${c.h} mm tall × ${c.w} mm wide${c.shroud ? ", PSU shroud" : ""}`,
    `motherboard: ${rig.board.ff} (${rig.board.w}×${rig.board.h} mm), ${rig.board.dimm.u.length} DIMM slots, ${rig.board.m2.length} M.2 slots shown`,
  ];
  const by = (kind: ModelKind) => rig.items.filter((i) => i.kind === kind && !i.ghost);
  for (const g of by("gpu")) lines.push(`graphics card: ${g.size[0]} mm long, ${(g.size[1] / 20.32).toFixed(1)} slots, ${g.look.fans} fans`);
  for (const k of by("cooler")) lines.push(`air cooler: ${k.size[2]} mm tall, ${k.extra?.towers === 2 ? "dual" : "single"} tower, ${k.look.fans} fan(s)`);
  for (const r of by("radiator")) lines.push(`radiator: ${r.size[0] - 38} mm at the top, ${r.extra?.radiatorFans} fans`);
  const ram = by("ram");
  if (ram.length) lines.push(`memory: ${ram.length} stick(s)`);
  const drives = [...by("m2"), ...by("ssd"), ...by("hdd")];
  if (drives.length) lines.push(`drives: ${drives.map((d) => (d.kind === "m2" ? "M.2" : d.kind === "hdd" ? '3.5"' : '2.5"')).join(", ")}`);
  const fans = by("fan");
  if (fans.length) lines.push(`case fans: ${fans.length}`);
  for (const cl of rig.clearances) lines.push(`${cl.label}: ${cl.mm >= 0 ? `${cl.mm} mm free` : `${-cl.mm} mm TOO BIG`}`);
  if (rig.assumed.length) lines.push(`assumed (fix with set_part_specs if you know the real value): ${rig.assumed.join("; ")}`);
  const looks = build.parts.filter((p) => p.look).length;
  lines.push(`looks set: ${looks} of ${build.parts.length} parts`);
  return lines.join("\n");
}
