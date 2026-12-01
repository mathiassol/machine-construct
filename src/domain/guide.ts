// Build guide: setup options, the prompt that asks the assistant for a guide, and the scene state
// at any step (which parts are boxed, on the table, mounted or removed; panel, power, screen, camera focus).
import { buildRig, type Rig, type RigItem } from "./rig";
import type { Build, BuildGuide, BuildKind, GuideAction, GuideSetup, GuideStep, Slot } from "./types";

export type Stage = "box" | "table" | "mounted" | "removed";
export type Screen = "off" | "post" | "bios" | "installer" | "desktop";
export type Focus = { kind: "overview" | "showcase" | "table" | "board" | "case" | "monitor" | "item"; key?: string };

export interface SceneState {
  /** Stage per part uid (and "ghost:<slot>" for parts being replaced). */
  stages: Record<string, Stage>;
  panelOn: boolean;
  powered: boolean;
  screen: Screen;
  cables: boolean;
  focus: Focus;
  /** Item keys to glow (what this step is about). */
  highlight: string[];
}

export const PHASES: { id: string; label: string; actions: GuideAction[] }[] = [
  { id: "prep", label: "Prepare", actions: ["overview", "unbox", "power_down", "open_case", "remove_part", "prep_case"] },
  { id: "board", label: "Motherboard", actions: ["install_cpu", "install_memory", "install_m2", "install_cooler"] },
  { id: "case", label: "Into the case", actions: ["install_motherboard", "install_psu", "install_gpu", "install_storage", "install_fans", "install_part", "connect_cables", "close_case"] },
  { id: "boot", label: "First boot", actions: ["power_on", "bios"] },
  { id: "software", label: "Software", actions: ["install_os", "drivers", "finish"] },
];

export const phaseOf = (action: GuideAction) => PHASES.find((p) => p.actions.includes(action)) ?? PHASES[0];

export interface OsOption {
  id: string;
  label: string;
  hint: string;
}

export const OS_OPTIONS: OsOption[] = [
  { id: "Windows 11", label: "Windows 11", hint: "Games and everyday apps" },
  { id: "Ubuntu", label: "Ubuntu", hint: "Popular, well supported Linux" },
  { id: "Fedora", label: "Fedora", hint: "Up-to-date Linux desktop" },
  { id: "Linux Mint", label: "Linux Mint", hint: "Easy start with Linux" },
  { id: "Bazzite", label: "Bazzite", hint: "Linux made for gaming" },
  { id: "Proxmox VE", label: "Proxmox VE", hint: "Virtual machines and containers" },
  { id: "TrueNAS SCALE", label: "TrueNAS SCALE", hint: "Storage server with ZFS" },
  { id: "Unraid", label: "Unraid", hint: "Flexible home server" },
  { id: "keep", label: "Keep my current system", hint: "No reinstall" },
  { id: "later", label: "Decide later", hint: "Stop after the first boot" },
];

export function osChoices(kind: BuildKind, mode: GuideSetup["mode"]): OsOption[] {
  const ids: Record<BuildKind, string[]> = {
    gaming: ["Windows 11", "Bazzite", "Ubuntu", "Fedora"],
    workstation: ["Windows 11", "Ubuntu", "Fedora", "Linux Mint"],
    server: ["Proxmox VE", "Ubuntu", "TrueNAS SCALE", "Unraid"],
    nas: ["TrueNAS SCALE", "Unraid", "Proxmox VE", "Ubuntu"],
    office: ["Windows 11", "Linux Mint", "Ubuntu", "Fedora"],
    custom: ["Windows 11", "Ubuntu", "Fedora", "Proxmox VE"],
  };
  const list = [...(mode === "upgrade" ? ["keep"] : []), ...ids[kind], "later"];
  return list.map((id) => OS_OPTIONS.find((o) => o.id === id)!).filter(Boolean);
}

export function extrasFor(kind: BuildKind, mode: GuideSetup["mode"]): string[] {
  const base = ["Update the BIOS", "Turn on memory profile (EXPO/XMP)", "Stress test and check temperatures", "Tidy cable management"];
  if (mode === "upgrade") base.push("Keep my files and settings");
  if (kind === "server" || kind === "nas") base.push("Set up drives (RAID/ZFS)", "Remote management (IPMI)");
  if (kind === "gaming") base.push("Benchmark and tune");
  return base;
}

export function defaultSetup(build: Build): GuideSetup {
  const mode: GuideSetup["mode"] = build.parts.some((p) => p.owned) ? "upgrade" : "new";
  return build.guideSetup ?? { mode, os: osChoices(build.kind, mode)[0].id, experience: "some", extras: ["Turn on memory profile (EXPO/XMP)"], notes: "" };
}

export function partsFingerprint(build: Build): string {
  return build.parts
    .map((p) => `${p.productId || p.name}x${p.quantity}${p.owned ? "o" : ""}`)
    .sort()
    .join("|");
}

export const guideIsStale = (build: Build) => !!build.guide && build.guide.fingerprint !== partsFingerprint(build);

const EXPERIENCE: Record<GuideSetup["experience"], string> = {
  first: "first build: explain every step and term plainly, say what 'right' looks and feels like, be reassuring but precise",
  some: "has built before: concise, focus on what is specific to these parts",
  pro: "experienced: checklist style, only the specifics and gotchas",
};

/** Hidden message that asks the build's assistant to write the guide. */
export function guidePrompt(setup: GuideSetup): string {
  const os = setup.os === "keep" ? "keep the current operating system (no reinstall; cover drivers and checks)" : setup.os === "later" ? "undecided (stop after first boot, BIOS and stability checks; mention making an install USB)" : setup.os;
  return [
    "Write a hands-on build guide for this build. It opens in the guide view with a 3D model of the parts.",
    `Mode: ${setup.mode === "upgrade" ? "upgrade of the computer the user already owns (owned parts are installed; new parts arrive in boxes; start by powering down and opening the case, take out what is replaced)" : "new build from parts in their boxes"}.`,
    `Operating system: ${os}.`,
    `Experience: ${EXPERIENCE[setup.experience]}.`,
    setup.extras.length ? `Include: ${setup.extras.join(", ")}.` : "",
    setup.notes.trim() ? `User notes: ${setup.notes.trim()}` : "",
    "Do this:",
    "1. Call inspect_3d_model. If a dimension is assumed and you know the real value (graphics card length and slot width, cooler height, radiator size), fix it with set_part_specs. Then check the case: recall how this exact case is built inside and its real outer size, and call set_case_layout to describe it (board orientation, where the power supply and drives sit, separate chambers, hot-swap bays, GPU mount, which panel opens, width/height/depth). Do this even when it is a standard tower, so the model is confirmed rather than guessed.",
    "2. Call set_part_look once with the real look of every part (main and accent colours, RGB or none, fan count, case panel), from what you know of each product, so the 3D model looks like what the user will hold.",
    "3. Call write_build_guide once with the complete guide, in the real order of work: from unboxing (or powering down) to first boot, BIOS, operating system, drivers and final checks. Give each step the scene action that matches what happens physically. Be specific to these exact parts: socket and orientation mark, which DIMM slots, which M.2 slot and its heatsink, the cooler's mounting kit and thermal paste, standoffs, PCIe power cables, front-panel and fan headers, BIOS settings (memory profile, Resizable BAR, fan curves), and the install USB made in advance. Put things people forget in tips and warnings, and give checks the user can tick.",
    "Then reply with one short sentence.",
  ]
    .filter(Boolean)
    .join("\n");
}

const INSTALL: Partial<Record<GuideAction, (it: RigItem) => boolean>> = {
  install_cpu: (it) => it.kind === "cpu",
  install_memory: (it) => it.kind === "ram",
  install_m2: (it) => it.kind === "m2",
  install_cooler: (it) => it.kind === "cooler" || it.kind === "pump" || it.kind === "radiator",
  install_motherboard: (it) => it.kind === "board",
  install_psu: (it) => it.kind === "psu",
  install_gpu: (it) => it.kind === "gpu",
  install_storage: (it) => it.kind === "ssd" || it.kind === "hdd",
  install_fans: (it) => it.kind === "fan" || it.kind === "radiator",
};

export function initialScene(rig: Rig, mode: GuideSetup["mode"]): SceneState {
  const stages: Record<string, Stage> = {};
  // Owned parts start inside the computer; a missing case or board is shown as already there.
  for (const it of rig.items) stages[it.partUid] = (mode === "upgrade" && it.owned) || (it.ghost && !it.owned) ? "mounted" : "box";
  const upgrade = mode === "upgrade";
  return { stages, panelOn: true, powered: upgrade, screen: upgrade ? "desktop" : "off", cables: upgrade, focus: { kind: "overview" }, highlight: [] };
}

const BOARD_PARENTED = (it: RigItem) => it.parent === "board";
const CASE_PARENTED = (it: RigItem) => it.parent === "case" && it.kind !== "board" && it.kind !== "panel";

/** Apply one step to the scene. Lenient: any order of steps gives a physically sensible picture. */
export function applyStep(state: SceneState, step: Pick<GuideStep, "action" | "target">, rig: Rig): SceneState {
  const s: SceneState = { ...state, stages: { ...state.stages }, highlight: [] };
  const caseUid = rig.items.find((i) => i.key === "case")!.partUid;
  const boardItem = rig.items.find((i) => i.key === "board")!;
  const real = rig.items.filter((i) => !i.ghost);
  const stageOf = (it: RigItem) => s.stages[it.partUid];
  const ensureCaseOpen = () => {
    if (s.stages[caseUid] !== "mounted") s.stages[caseUid] = "mounted";
    s.panelOn = false;
  };
  const ensureBoardOut = () => {
    if (stageOf(boardItem) === "box") s.stages[boardItem.partUid] = "table";
  };
  const mount = (items: RigItem[]) => {
    for (const it of items) {
      if (stageOf(it) === "removed") continue;
      if (BOARD_PARENTED(it)) ensureBoardOut();
      if (CASE_PARENTED(it) || it.kind === "board") ensureCaseOpen();
      // A replaced part comes out when its successor goes in.
      for (const g of rig.items) if (g.ghost && g.slot === it.slot && s.stages[g.partUid] === "mounted") s.stages[g.partUid] = "removed";
      s.stages[it.partUid] = "mounted";
    }
    s.highlight = items.map((i) => i.key);
  };
  const focusOn = (items: RigItem[]) => {
    const it = items[0];
    if (!it) return;
    if (it.kind === "board") s.focus = { kind: "case" };
    else if (BOARD_PARENTED(it) && stageOf(boardItem) !== "mounted") s.focus = { kind: "board", key: it.key };
    else s.focus = { kind: "item", key: it.key };
  };
  const bySlot = (slot?: Slot) => (slot ? real.filter((i) => i.slot === slot && !i.owned) : []);

  const install = INSTALL[step.action];
  if (install) {
    let items = real.filter((i) => install(i) && !i.owned);
    if (step.target && step.action !== "install_motherboard") {
      const t = items.filter((i) => i.slot === step.target);
      if (t.length) items = t;
    }
    if (!items.length) items = bySlot(step.target);
    mount(items);
    focusOn(items);
    return s;
  }

  switch (step.action) {
    case "overview":
      s.focus = { kind: "overview" };
      break;
    case "unbox": {
      const targets = step.target ? real.filter((i) => i.slot === step.target) : real;
      for (const it of targets) if (stageOf(it) === "box") s.stages[it.partUid] = it.key === "case" || it.key === "panel" ? "mounted" : "table";
      s.highlight = targets.map((i) => i.key);
      s.focus = { kind: "table" };
      break;
    }
    case "prep_case":
      ensureCaseOpen();
      s.focus = { kind: "case" };
      break;
    case "install_part": {
      const items = step.target ? bySlot(step.target) : real.filter((i) => i.kind === "card" && !i.owned);
      mount(items);
      focusOn(items);
      break;
    }
    case "connect_cables":
      s.cables = true;
      s.focus = { kind: "case" };
      break;
    case "close_case":
      s.panelOn = true;
      s.focus = { kind: "case" };
      break;
    case "power_down":
      s.powered = false;
      s.screen = "off";
      s.focus = { kind: "overview" };
      break;
    case "open_case":
      s.panelOn = false;
      s.powered = false;
      s.screen = "off";
      s.focus = { kind: "case" };
      break;
    case "remove_part": {
      const out = rig.items.filter((i) => i.slot === step.target && (i.ghost || i.owned) && s.stages[i.partUid] === "mounted");
      if (out.length) s.panelOn = false;
      for (const it of out) s.stages[it.partUid] = "removed";
      s.highlight = out.map((i) => i.key);
      s.focus = { kind: "case" };
      break;
    }
    case "power_on":
      s.powered = true;
      s.screen = "post";
      s.focus = { kind: "showcase" };
      break;
    case "bios":
      s.powered = true;
      s.screen = "bios";
      s.focus = { kind: "monitor" };
      break;
    case "install_os":
      s.powered = true;
      s.screen = "installer";
      s.focus = { kind: "monitor" };
      break;
    case "drivers":
      s.powered = true;
      s.screen = "desktop";
      s.focus = { kind: "monitor" };
      break;
    case "finish":
      for (const it of real) if (s.stages[it.partUid] === "box" || s.stages[it.partUid] === "table") s.stages[it.partUid] = "mounted";
      for (const g of rig.items) if (g.ghost && s.stages[g.partUid] === "mounted" && real.some((r) => r.slot === g.slot)) s.stages[g.partUid] = "removed";
      s.panelOn = true;
      s.cables = true;
      s.powered = true;
      s.screen = "desktop";
      s.focus = { kind: "showcase" };
      break;
  }
  return s;
}

/** Scene after completing steps 0..index (inclusive). */
export function sceneAt(build: Build, guide: Pick<BuildGuide, "steps" | "setup">, index: number, rig: Rig = buildRig(build, guide.setup.mode)): SceneState {
  let s = initialScene(rig, guide.setup.mode);
  for (let i = 0; i <= Math.min(index, guide.steps.length - 1); i++) s = applyStep(s, guide.steps[i], rig);
  return s;
}

/** New parts that no step installs (a hint for the assistant to fix its guide). */
export function uncoveredParts(build: Build, steps: Pick<GuideStep, "action" | "target">[], mode: GuideSetup["mode"]): string[] {
  const rig = buildRig(build, mode);
  let s = initialScene(rig, mode);
  for (const st of steps) if (st.action !== "finish") s = applyStep(s, st, rig);
  const missing = new Set<string>();
  for (const it of rig.items) if (!it.ghost && !it.owned && s.stages[it.partUid] !== "mounted" && it.kind !== "panel") missing.add(it.name);
  return [...missing];
}

export function guideAsText(guide: BuildGuide): string {
  const out = [`# ${guide.title}`, guide.summary, "", `About ${Math.round(guide.totalMinutes / 6) / 10} h. Tools: ${guide.tools.join(", ")}`, ""];
  guide.steps.forEach((s, i) => {
    out.push(`## ${i + 1}. ${s.title}`);
    s.body.forEach((b) => out.push(`- ${b}`));
    s.tips?.forEach((t) => out.push(`- Tip: ${t}`));
    s.warnings?.forEach((w) => out.push(`- Careful: ${w}`));
    s.checks?.forEach((c) => out.push(`- [ ] ${c}`));
    out.push("");
  });
  return out.join("\n");
}
