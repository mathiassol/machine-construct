// Physical layout of a build for the 3D guide: real-world dimensions (mm) from specs and form-factor
// standards, the case's interior design (chambers, where the PSU, board and drives go), where every
// part mounts, and the clearances that result. Pure data, no rendering.
import type { Build, BuildPart, CaseLayout, FormFactor, PartLook, Slot } from "./types";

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

/** Placement in a parent frame: position (mm) plus either Euler rotation (XYZ) or the directions the local axes point. */
export interface Mount {
  pos: Vec3;
  rot?: Vec3;
  basis?: [Vec3, Vec3, Vec3];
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
  mount: Mount;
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

export interface ResolvedLayout {
  board: CaseLayout["board"];
  psu: CaseLayout["psu"];
  shroud: boolean;
  drives: { bays35: number; bays25: number; place: NonNullable<CaseLayout["drives"]>["place"]; hotswap: boolean };
  gpu: NonNullable<CaseLayout["gpu"]>;
  access: NonNullable<CaseLayout["access"]>;
  note?: string;
  /** True when nobody described this case's interior (a standard design is shown). */
  assumed: boolean;
}

/**
 * Case frame: x runs rear (0) to front (d), y floor (0) to top (h), z from the far wall (0) to the near
 * side panel (w). The motherboard chamber spans x 0..mainD and z trayZ..w; a side chamber spans x mainD..d;
 * a rear chamber spans z 0..trayZ (behind the motherboard tray).
 */
export interface CaseDims {
  d: number;
  h: number;
  w: number;
  layout: ResolvedLayout;
  mainD: number;
  trayZ: number;
  /** Height of the PSU shroud (0 = none). */
  shroud: number;
  /** Height of the zone under a lying motherboard (bottom PSU). */
  floor: number;
  /** Drive cages for drawing: bays stacked flat, or standing side by side; optional backplane. */
  cages: { pos: Vec3; size: Vec3; bays: number; pitch: number; hotswap: boolean; backX?: number; standing?: boolean }[];
}

export interface Rig {
  case: CaseDims;
  board: BoardLayout;
  /** Motherboard placement in the case frame (board origin = top-left corner of the component side). */
  boardMount: Mount;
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
const HALF_PI = Math.PI / 2;

/** The case's interior design: what the assistant described, or a standard design guessed from the listing. */
export function resolveLayout(build: Build): ResolvedLayout {
  const c = first(build, "case");
  const s = c?.specs ?? {};
  const given = c?.layout;
  const text = `${s.caseType ?? ""} ${c?.name ?? ""}`;
  const hdds = build.parts.filter((p) => p.slot === "storage" && storageKind(p) === "hdd").reduce((n, p) => n + p.quantity, 0);
  const bays35 = clamp(Math.max(given?.drives?.bays35 ?? Math.min(s.bays35 ?? 0, 8), hdds), 0, 16);
  const bays25 = clamp(given?.drives?.bays25 ?? 0, 0, 12);
  if (given) {
    const chamber = given.psu === "side_chamber" || given.psu === "rear_chamber" ? given.psu : "front";
    return {
      board: given.board,
      psu: given.psu,
      shroud: given.shroud ?? (given.psu === "bottom" && given.board === "vertical"),
      drives: { bays35, bays25, place: given.drives?.place ?? chamber, hotswap: given.drives?.hotswap ?? false },
      gpu: given.gpu ?? "slot",
      access: given.access ?? (given.board === "horizontal" ? "top" : "side"),
      note: given.note,
      assumed: false,
    };
  }
  const horizontal = /\b(htpc|desktop|rack|[1-4]u|test ?bench|open ?frame|bench ?table)\b/i.test(text);
  const nas = /\bnas\b/i.test(text);
  return {
    board: horizontal ? "horizontal" : "vertical",
    psu: nas || horizontal ? "side_chamber" : "bottom",
    shroud: !nas && !horizontal,
    drives: { bays35, bays25, place: nas ? "side_chamber" : horizontal ? "bottom" : "front", hotswap: nas },
    gpu: "slot",
    access: horizontal ? "top" : "side",
    assumed: true,
  };
}

export function describeLayout(l: ResolvedLayout): string {
  const psu: Record<ResolvedLayout["psu"], string> = {
    bottom: l.shroud ? "PSU at the bottom under a shroud" : "PSU at the bottom",
    top: "PSU at the top",
    front: "PSU at the front",
    side_chamber: "PSU in its own chamber beside the motherboard",
    rear_chamber: "PSU in a chamber behind the motherboard tray",
  };
  const where: Record<ResolvedLayout["drives"]["place"], string> = { front: "a front cage", bottom: "the floor", top: "the top", side_chamber: "the side chamber", rear_chamber: "the rear chamber" };
  const bays = l.drives.bays35 ? `, ${l.drives.bays35}× 3.5" bays in ${where[l.drives.place]}${l.drives.hotswap ? " (hot-swap)" : ""}` : "";
  const gpu = l.gpu === "slot" ? "" : l.gpu === "vertical" ? ", vertical GPU mount" : ", GPU on a riser";
  return `motherboard ${l.board === "vertical" ? "upright" : "lying flat"}, ${psu[l.psu]}${bays}${gpu}, opens from the ${l.access}`;
}

interface Solved {
  cd: CaseDims;
  boardMount: Mount;
  psu: Mount;
  bay35(i: number): Mount;
  bay25(i: number): Mount;
  fan(i: number): Mount;
  radiator(len: number): Mount;
  gpuCase(t: number): Mount;
}

/** Work out chambers, outer size and mounting points from the layout and the parts that must fit. */
function solveCase(build: Build, board: BoardLayout, L: ResolvedLayout): Solved {
  const cs = first(build, "case")?.specs ?? {};
  const cooler = first(build, "cooler");
  const coolerH = !cooler ? 60 : isAio(cooler) ? 46 : (cooler.specs.heightMm ?? 155);
  const gpu = first(build, "gpu");
  const gpuLen = gpu ? (gpu.specs.lengthMm ?? 300) : 0;
  const psuPart = first(build, "psu");
  const sfx = /sfx/i.test(psuPart?.specs.psuFormat ?? psuPart?.name ?? "");
  const [pl, ph, pw] = sfx ? [100, 64, 125] : [160, 86, 150];
  const vertical = L.board === "vertical";
  const bays35 = L.drives.bays35;
  const pitch = L.drives.hotswap ? 30 : 32;

  const side = L.psu === "side_chamber" || L.drives.place === "side_chamber";
  const rear = L.psu === "rear_chamber" || L.drives.place === "rear_chamber";
  let sideD = side ? Math.max(150, L.psu === "side_chamber" ? pl + 24 : 0, L.drives.place === "side_chamber" && bays35 ? 176 : 0) : 0;
  const rearW = rear ? 120 : 0;
  // A drive deck under everything else: pick the arrangement (stacked columns or standing rows) that keeps it lowest.
  const wGuess = cs.caseWidthMm ?? clamp(rearW + (vertical ? coolerH + 53 : board.h + 55), 140, 520);
  const deck = L.drives.place === "bottom" && bays35 ? planDeck(bays35, wGuess) : null;
  const bottomZone = Math.max(L.psu === "bottom" ? (vertical ? 108 : 96) : 0, deck ? deck.height : 0);
  const topZone = L.psu === "top" ? 100 : 0;
  const gpuInSlot = !!gpu && L.gpu === "slot";

  let mainD = Math.max(board.w + 60, gpuInSlot ? gpuLen + 45 : 0, L.drives.place === "front" && bays35 ? board.w + 40 : 0, 200);
  const mainW = vertical ? coolerH + 7 + 12 + 34 : board.h + 55;
  const mainH = vertical ? board.h + 45 + bottomZone + topZone : bottomZone + 12 + Math.max(coolerH + 7, gpuInSlot ? 132 : 0, 50) + 30;
  const sideH = side ? (L.psu === "side_chamber" ? ph + 14 : 0) + (L.drives.place === "side_chamber" ? bays35 * pitch : 0) + 30 : 0;
  const rearH = rear ? (L.psu === "rear_chamber" ? pw + 30 : 0) + 40 : 0;

  const d = cs.caseDepthMm ?? clamp(mainD + sideD, 250, 720);
  const h = cs.caseHeightMm ?? clamp(Math.max(mainH, sideH, rearH), 200, 650);
  const w = cs.caseWidthMm ?? clamp(rearW + mainW, 140, 520);
  // Real dimensions win: fit the chambers inside them.
  if (mainD + sideD > d) {
    mainD = Math.max(board.w + 20, d - sideD);
    sideD = Math.max(0, d - mainD);
  } else if (cs.caseDepthMm) mainD = d - sideD;
  const trayZ = Math.min(rearW, Math.max(0, w - (vertical ? 80 : board.h + 10)));
  const shroud = L.shroud && L.psu === "bottom" && vertical ? Math.min(108, Math.max(0, h - board.h - 40)) : 0;
  const floor = vertical ? 0 : bottomZone;
  const innerZ = (size: number) => trayZ + Math.max(4, (w - trayZ - size) / 2);

  const boardMount: Mount = vertical
    ? { pos: [20, h - topZone - 25, trayZ + 12] }
    : { pos: [20, floor + 12, trayZ + Math.max(16, (w - trayZ - board.h) / 2)], rot: [-HALF_PI, 0, 0] };

  // A front PSU next to a lying board stands on end when there isn't room for it to lie down.
  const frontFree = mainD - (vertical ? 0 : 20 + board.w) - 10;
  const psu: Mount =
    L.psu === "bottom" ? { pos: [8, 6, innerZ(pw)] }
    : L.psu === "top" ? { pos: [8, h - 6 - ph, innerZ(pw)] }
    : L.psu === "front" ? (frontFree >= pl ? { pos: [mainD - 8 - pl, floor + 6, innerZ(pw)] } : { pos: [mainD - 8, floor + 6, innerZ(pw)], rot: [0, 0, HALF_PI] })
    : L.psu === "side_chamber" ? { pos: [mainD + Math.max(6, (sideD - pl) / 2), 6, (w - pw) / 2] }
    : { pos: [8, 10 + pw, 6], rot: [HALF_PI, 0, 0] };

  // Drive cage
  const place = L.drives.place;
  const cageX = place === "side_chamber" ? mainD + Math.max(6, (sideD - 152) / 2) : place === "bottom" ? (L.psu === "bottom" ? pl + 30 : 20) : mainD - 172;
  const cageY0 = place === "side_chamber" ? (L.psu === "side_chamber" ? ph + 16 : 8) : place === "top" ? h - 12 - bays35 * pitch : 6;
  const bay35 = (i: number): Mount => {
    if (place === "rear_chamber") {
      const per = Math.max(1, Math.floor((trayZ - 6) / 28));
      return { pos: [(L.psu === "rear_chamber" ? pl + 30 : 30) + Math.floor(i / per) * 160, h - 24, 6 + (i % per) * 28], rot: [HALF_PI, 0, 0] };
    }
    if (place === "bottom" && deck) {
      const x0 = d - 22 - 147;
      if (deck.standing) {
        const row = Math.floor(i / deck.perLine);
        const col = i % deck.perLine;
        return { pos: [x0, 8 + 101 + row * 111, 12 + col * 29], rot: [HALF_PI, 0, 0] };
      }
      const col = Math.floor(i / deck.perLine);
      const j = i % deck.perLine;
      return { pos: [x0, 8 + j * 30 + 3, 9 + col * 104 + 1] };
    }
    return { pos: [cageX + 2, cageY0 + 4 + i * pitch, place === "side_chamber" ? (w - 101) / 2 : innerZ(101)] };
  };
  const cages: CaseDims["cages"] = [];
  if (bays35 && place !== "rear_chamber" && place !== "bottom") {
    cages.push({ pos: [cageX, cageY0, place === "side_chamber" ? (w - 108) / 2 : innerZ(108)], size: [152, bays35 * pitch + 8, 108], bays: bays35, pitch, hotswap: L.drives.hotswap, backX: L.drives.hotswap ? (place === "side_chamber" ? mainD + 4 : cageX - 4) : undefined });
  }
  if (deck) {
    const x0 = d - 22 - 147;
    const back = L.drives.hotswap ? x0 - 6 : undefined;
    if (deck.standing) {
      cages.push({ pos: [x0, 8, 10], size: [147, deck.lines * 111, deck.perLine * 29 + 4], bays: deck.perLine, pitch: 29, hotswap: L.drives.hotswap, backX: back, standing: true });
    } else {
      for (let c = 0; c < deck.lines; c++) {
        const n = Math.min(deck.perLine, bays35 - c * deck.perLine);
        cages.push({ pos: [x0, 8, 8 + c * 104], size: [147, deck.perLine * 30 + 6, 103], bays: n, pitch: 30, hotswap: L.drives.hotswap, backX: back });
      }
    }
  }
  const bay25 = (i: number): Mount => {
    if (place === "side_chamber" && side) return { pos: [cageX + 26, cageY0 + 6 + bays35 * pitch + i * 12, (w - 70) / 2] };
    if (rear) return { pos: [mainD - 130 - i * 110, h / 2 + 40, Math.max(2, trayZ - 10)], rot: [HALF_PI, 0, 0] };
    return { pos: [mainD - 128 - i * 110, (shroud || floor || 10) + 1, w - 88] };
  };

  const frontMax = Math.max(1, Math.min(3, Math.floor((h - 40) / 125)));
  const fan = (n: number): Mount => {
    if (n < frontMax) return { pos: [d - 18, h - 85 - n * 125, w / 2] };
    if (n === frontMax) return { pos: [15, vertical ? h - topZone - 105 : floor + 80, innerZ(0) + (vertical ? 10 : 0)] };
    return { pos: [mainD / 2 - 60 + (n - frontMax - 1) * 125, h - 18, innerZ(0)], rot: [0, 0, HALF_PI] };
  };
  const radiator = (len: number): Mount =>
    vertical && topZone === 0 && len <= mainD - 30
      ? { pos: [mainD / 2 + 10, h - 34, innerZ(0) + 10] }
      : { pos: [mainD - 32, h / 2, innerZ(0)], rot: [0, 0, HALF_PI] };
  // Vertical / riser GPU: stands with its length upright and its fans facing the side panel.
  const gpuCase = (t: number): Mount => ({ pos: [mainD - 18, (vertical ? shroud || 10 : floor) + 20, w - 28 - t], basis: [[0, 1, 0], [0, 0, -1], [-1, 0, 0]] });

  return { cd: { d, h, w, layout: L, mainD, trayZ, shroud, floor, cages }, boardMount, psu, bay35, bay25, fan, radiator, gpuCase };
}

/** Lowest drive deck for n 3.5" drives across a case width: stacked flat in columns, or standing in rows. */
function planDeck(n: number, width: number): { standing: boolean; perLine: number; lines: number; height: number } {
  const usable = Math.max(110, width - 16);
  const cols = Math.max(1, Math.floor(usable / 104));
  const perCol = Math.ceil(n / cols);
  const flat = { standing: false, perLine: perCol, lines: Math.ceil(n / perCol), height: perCol * 30 + 22 };
  const perRow = Math.max(1, Math.floor(usable / 29));
  const rows = Math.ceil(n / perRow);
  const stand = { standing: true, perLine: perRow, lines: rows, height: rows * 111 + 22 };
  return stand.height < flat.height ? stand : flat;
}

/** Lay out every part of the build in 3D. `mode` decides whether replaced parts get an "old part" stand-in. */
export function buildRig(build: Build, mode: "new" | "upgrade" = "new"): Rig {
  const board = boardLayout(build);
  const layout = resolveLayout(build);
  const S = solveCase(build, board, layout);
  const cd = S.cd;
  const items: RigItem[] = [];
  const assumed: string[] = [];
  const clearances: Rig["clearances"] = [];
  const push = (it: RigItem) => items.push(it);
  const vertical = layout.board === "vertical";

  const casePart = first(build, "case");
  const top = layout.access === "top";
  push({ key: "case", partUid: casePart?.uid ?? "ghost:case", slot: "case", kind: "case", name: casePart?.name ?? "Case", size: [cd.d, cd.h, cd.w], look: partLook(casePart ?? null, "case"), owned: !!casePart?.owned, ghost: !casePart, parent: "world", mount: { pos: [0, 0, 0] } });
  push({ key: "panel", partUid: casePart?.uid ?? "ghost:case", slot: "case", kind: "panel", name: top ? "Top panel" : "Side panel", size: [cd.d, top ? cd.w : cd.h, 4], look: partLook(casePart ?? null, "case"), owned: !!casePart?.owned, ghost: !casePart, parent: "case", mount: top ? { pos: [0, cd.h, cd.w], rot: [-HALF_PI, 0, 0] } : { pos: [0, 0, cd.w] } });
  if (!casePart) assumed.push("case size (no case in the build)");
  else if (!casePart.specs.caseHeightMm) assumed.push(`case size estimated as ${cd.w}×${cd.h}×${cd.d} mm (width×height×depth) from the parts and layout`);
  if (casePart && layout.assumed) assumed.push("case interior layout (a standard design is shown)");

  const mobo = first(build, "motherboard");
  push({ key: "board", partUid: mobo?.uid ?? "ghost:motherboard", slot: "motherboard", kind: "board", name: mobo?.name ?? "Motherboard", size: [board.w, board.h, 2], look: partLook(mobo ?? null, "board"), owned: !!mobo?.owned, ghost: !mobo, parent: "case", mount: S.boardMount });
  if (mobo && !mobo.specs.formFactor) assumed.push(`motherboard form factor (using ${board.ff})`);

  const zClear = (h: number) => (vertical ? cd.w - (S.boardMount.pos[2] + 7 + h) - 4 : cd.h - (S.boardMount.pos[1] + 7 + h) - 4);
  let hdd = 0;
  let ssd = 0;
  for (const p of build.parts) {
    const base = { partUid: p.uid, slot: p.slot, name: p.name, owned: !!p.owned };
    switch (p.slot) {
      case "cpu":
        push({ ...base, key: `${p.uid}`, kind: "cpu", size: [40, 40, 5], look: partLook(p, "cpu"), parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 2] } });
        break;
      case "cooler": {
        if (isAio(p)) {
          const m = p.name.match(/\b(120|140|240|280|360|420)\b/);
          const rad = p.specs.radiatorMm ?? (m ? Number(m[1]) : 240);
          if (!p.specs.radiatorMm) assumed.push(`radiator size (using ${rad} mm)`);
          const fanSize = rad % 140 === 0 ? 140 : 120;
          const radLen = Math.min(rad + 38, Math.max(cd.mainD, cd.h) - 40);
          push({ ...base, key: `${p.uid}:pump`, kind: "pump", size: [62, 62, 46], look: partLook(p, "pump"), parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 7] } });
          push({ ...base, key: `${p.uid}:rad`, kind: "radiator", size: [radLen, 54, fanSize + 4], look: partLook(p, "radiator"), parent: "case", mount: S.radiator(radLen), extra: { radiatorFans: Math.max(1, Math.round(rad / fanSize)) } });
        } else {
          const h = p.specs.heightMm ?? 155;
          if (!p.specs.heightMm) assumed.push("cooler height (using 155 mm)");
          const look = partLook(p, "cooler");
          const towers = /dual|twin|d15|ak620|ak500d|phantom|nh-d|dark rock pro|\bpro 5\b/i.test(p.name) ? 2 : 1;
          push({ ...base, key: p.uid, kind: "cooler", size: [towers === 2 ? 130 : 78, 128, h], look: { ...look, fans: p.look?.fans ?? (towers === 2 ? 2 : 1) }, parent: "board", mount: { pos: [board.socket.u, -board.socket.v, 7] }, extra: { towers } });
          clearances.push({ label: vertical ? "cooler to side panel" : "cooler to top panel", mm: Math.round(zClear(h)) });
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
        for (let i = 0; i < clamp(p.quantity, 1, 8); i++) {
          if (kind === "m2") {
            const n = items.filter((x) => x.kind === "m2").length;
            const at = board.m2[n % board.m2.length];
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [80, 22, 3], look: partLook(p, "m2"), parent: "board", mount: { pos: [at.u + 40, -at.v, 1.5] } });
          } else if (kind === "hdd") {
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [147, 26, 101], look: partLook(p, "hdd"), parent: "case", mount: S.bay35(hdd++) });
          } else {
            push({ ...base, key: `${p.uid}:${i}`, kind, size: [100, 7, 70], look: partLook(p, "ssd"), parent: "case", mount: S.bay25(ssd++) });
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
        const t = slots * 20.32;
        const inSlot = layout.gpu === "slot" || n > 0;
        push({
          ...base,
          key: p.uid,
          kind: "gpu",
          size: [len, t, 126],
          look: { ...look, fans: p.look?.fans ?? (len < 230 ? 1 : len < 280 ? 2 : 3) },
          parent: inSlot ? "board" : "case",
          mount: inSlot ? { pos: [-18, -board.pcie[Math.min(n, board.pcie.length - 1)] + 4, 10] } : S.gpuCase(t),
        });
        const maxLen = inSlot ? (first(build, "case")?.specs.maxGpuLengthMm ?? cd.mainD - 45) : cd.h - 40;
        clearances.push({ label: inSlot ? "graphics card to front" : "graphics card to top", mm: Math.round(maxLen - len) });
        break;
      }
      case "network":
      case "other": {
        const used = items.filter((x) => (x.kind === "gpu" && x.parent === "board") || x.kind === "card").length;
        const at = board.pcie[Math.min(used + (items.some((x) => x.kind === "gpu" && x.parent === "board") ? 1 : 0), board.pcie.length - 1)];
        push({ ...base, key: p.uid, kind: "card", size: [125, 18, 68], look: partLook(p, "card"), parent: "board", mount: { pos: [-18, -at + 4, 10] } });
        break;
      }
      case "psu": {
        const sfx = /sfx/i.test(p.specs.psuFormat ?? p.name);
        const size: Vec3 = sfx ? [100, 64, 125] : [160, 86, 150];
        push({ ...base, key: p.uid, kind: "psu", size, look: partLook(p, "psu"), parent: "case", mount: S.psu, extra: { wattage: p.specs.wattage, sfx } });
        break;
      }
      case "fans": {
        const count = fanCount(p);
        for (let i = 0; i < count; i++) {
          const n = items.filter((x) => x.kind === "fan").length;
          push({ ...base, key: `${p.uid}:${i}`, kind: "fan", size: [25, 120, 120], look: partLook(p, "fan"), parent: "case", mount: S.fan(n) });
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

  return { case: cd, board, boardMount: S.boardMount, items, assumed, clearances };
}

/** Plain-language report for the assistant: layout and dimensions used, clearances and guesses to fix. */
export function rigReport(build: Build): string {
  const rig = buildRig(build);
  const c = rig.case;
  const lines = [
    `case: ${c.w} mm wide × ${c.h} mm tall × ${c.d} mm deep`,
    `case layout: ${describeLayout(c.layout)}${c.layout.assumed ? " — ASSUMED standard design, not checked against the real case" : c.layout.note ? ` — ${c.layout.note}` : ""}`,
    `motherboard: ${rig.board.ff} (${rig.board.w}×${rig.board.h} mm), ${rig.board.dimm.u.length} DIMM slots, ${rig.board.m2.length} M.2 slots shown`,
  ];
  const by = (kind: ModelKind) => rig.items.filter((i) => i.kind === kind && !i.ghost);
  for (const g of by("gpu")) lines.push(`graphics card: ${g.size[0]} mm long, ${(g.size[1] / 20.32).toFixed(1)} slots, ${g.look.fans} fans${g.parent === "case" ? ", mounted vertically" : ""}`);
  for (const k of by("cooler")) lines.push(`air cooler: ${k.size[2]} mm tall, ${k.extra?.towers === 2 ? "dual" : "single"} tower, ${k.look.fans} fan(s)`);
  for (const r of by("radiator")) lines.push(`radiator: ${r.size[0] - 38} mm, ${r.extra?.radiatorFans} fans`);
  const ram = by("ram");
  if (ram.length) lines.push(`memory: ${ram.length} stick(s)`);
  const drives = [...by("m2"), ...by("ssd"), ...by("hdd")];
  if (drives.length) lines.push(`drives: ${drives.map((d) => (d.kind === "m2" ? "M.2" : d.kind === "hdd" ? '3.5"' : '2.5"')).join(", ")}`);
  const fans = by("fan");
  if (fans.length) lines.push(`case fans: ${fans.length}`);
  for (const cl of rig.clearances) lines.push(`${cl.label}: ${cl.mm >= 0 ? `${cl.mm} mm free` : `${-cl.mm} mm TOO BIG`}`);
  if (rig.assumed.length) lines.push(`assumed: ${rig.assumed.join("; ")}`);
  lines.push(
    "check: compare the case layout and shape with the real product. If it is built differently (power supply beside or behind the motherboard, a separate drive chamber, hot-swap bays, the board lying flat, a cube, wide or desktop shape, a vertical GPU mount, a top lid), describe it with set_case_layout, including the real outer dimensions.",
  );
  const looks = build.parts.filter((p) => p.look).length;
  lines.push(`looks set: ${looks} of ${build.parts.length} parts`);
  return lines.join("\n");
}
