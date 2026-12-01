import { SLOTS, SLOT_BY_ID, isEssential } from "./categories";
import { estimatePower } from "./power";
import type { Build, BuildPart, NormalizedSpecs, Slot } from "./types";

export type Severity = "error" | "warning" | "info";

export interface Issue {
  id: string;
  severity: Severity;
  title: string;
  detail: string;
  slots: Slot[];
}

export interface CompatReport {
  issues: Issue[];
  status: "ok" | "warning" | "error" | "incomplete";
  powerW: number;
  psuW?: number;
}

type BuildLike = Pick<Build, "parts" | "kind">;

/** Cooler mounting families: a cooler listing any member fits the others. */
const MOUNT_GROUPS: string[][] = [
  ["AM2", "AM3", "AM3+", "AM4", "AM5", "FM2", "FM2+"],
  ["LGA1700", "LGA1851"],
  ["LGA1150", "LGA1151", "LGA1155", "LGA1156", "LGA1200"],
  ["LGA2011", "LGA2011-3", "LGA2066"],
  ["TR4", "STRX4", "STR5", "SP3", "SP6"],
];

function mountFits(cpuSocket: string, coolerSockets: string[]): boolean {
  if (coolerSockets.includes(cpuSocket)) return true;
  const group = MOUNT_GROUPS.find((g) => g.includes(cpuSocket));
  return !!group && coolerSockets.some((s) => group.includes(s));
}

const first = (parts: BuildPart[], slot: Slot) => parts.find((p) => p.slot === slot);
const all = (parts: BuildPart[], slot: Slot) => parts.filter((p) => p.slot === slot);
const qty = (p: BuildPart) => Math.max(1, p.quantity);

function rules(build: BuildLike): Issue[] {
  const { parts, kind } = build;
  const out: Issue[] = [];
  const push = (i: Issue) => out.push(i);
  const cpu = first(parts, "cpu");
  const mb = first(parts, "motherboard");
  const cs = first(parts, "case");
  const psu = first(parts, "psu");
  const cooler = first(parts, "cooler");
  const rams = all(parts, "memory");
  const gpus = all(parts, "gpu");
  const drives = all(parts, "storage");
  const headless = kind === "server" || kind === "nas";

  // Socket
  if (cpu && mb) {
    const a = cpu.specs.socket;
    const b = mb.specs.socket;
    if (a && b && a !== b) {
      push({ id: "socket", severity: "error", title: "Socket mismatch", detail: `The processor uses ${a} but the motherboard is ${b}.`, slots: ["cpu", "motherboard"] });
    } else if (!a || !b) {
      push({ id: "socket-unknown", severity: "info", title: "Socket not verified", detail: "Socket data is missing for the processor or motherboard.", slots: ["cpu", "motherboard"] });
    }
  }

  // Memory type
  for (const ram of rams) {
    const t = ram.specs.memoryType;
    if (!t) continue;
    if (mb?.specs.memoryType && mb.specs.memoryType !== t) {
      push({ id: `memtype-${ram.uid}`, severity: "error", title: "Memory type mismatch", detail: `${t} memory won't fit a ${mb.specs.memoryType} motherboard.`, slots: ["memory", "motherboard"] });
    } else if (!mb && cpu?.specs.memoryTypes && !cpu.specs.memoryTypes.includes(t)) {
      push({ id: `memtype-cpu-${ram.uid}`, severity: "error", title: "Memory type mismatch", detail: `The processor supports ${cpu.specs.memoryTypes.join("/")}, not ${t}.`, slots: ["memory", "cpu"] });
    }
    if (ram.specs.registered && mb && mb.specs.ecc === false) {
      push({ id: `rdimm-${ram.uid}`, severity: "error", title: "Registered memory needs a server board", detail: "RDIMM modules only work on server/workstation boards that support them.", slots: ["memory", "motherboard"] });
    }
  }

  if (mb && rams.length && (!mb.specs.memoryType || rams.some((r) => !r.specs.memoryType))) {
    push({ id: "memtype-unknown", severity: "info", title: "Memory type not verified", detail: "Memory type data is missing for the board or memory.", slots: ["memory", "motherboard"] });
  }

  // Memory slots and capacity
  if (mb && rams.length) {
    const sticks = rams.reduce((a, r) => a + (r.specs.modules ?? 1) * qty(r), 0);
    if (mb.specs.memorySlots && sticks > mb.specs.memorySlots) {
      push({ id: "memslots", severity: "error", title: "Not enough memory slots", detail: `${sticks} modules selected, the board has ${mb.specs.memorySlots} slots.`, slots: ["memory", "motherboard"] });
    }
    const gb = rams.reduce((a, r) => a + (r.specs.capacityGB ?? 0) * qty(r), 0);
    if (mb.specs.maxMemoryGB && gb > mb.specs.maxMemoryGB) {
      push({ id: "memmax", severity: "warning", title: "More memory than the board supports", detail: `${gb} GB selected, the board supports up to ${mb.specs.maxMemoryGB} GB.`, slots: ["memory", "motherboard"] });
    }
  }

  // Board ↔ case
  if (mb && cs) {
    const ff = mb.specs.formFactor;
    const sup = cs.specs.supportedFormFactors;
    if (ff && sup && !sup.includes(ff)) {
      push({ id: "formfactor", severity: "error", title: "Motherboard doesn't fit the case", detail: `${ff} board, the case supports ${sup.join(", ")}.`, slots: ["motherboard", "case"] });
    } else if (!ff || !sup) {
      push({ id: "formfactor-unknown", severity: "info", title: "Board size not verified", detail: "Form factor data is missing for the motherboard or case.", slots: ["motherboard", "case"] });
    }
  }

  // GPU clearance
  if (cs && gpus.length) {
    for (const g of gpus) {
      const len = g.specs.lengthMm;
      const max = cs.specs.maxGpuLengthMm;
      if (len && max) {
        if (len > max) push({ id: `gpulen-${g.uid}`, severity: "error", title: "Graphics card too long", detail: `The card is ${len} mm, the case fits ${max} mm.`, slots: ["gpu", "case"] });
        else if (max - len < 10) push({ id: `gpulen-tight-${g.uid}`, severity: "warning", title: "Tight graphics card fit", detail: `Only ${max - len} mm to spare; front fans or radiators may collide.`, slots: ["gpu", "case"] });
      } else {
        push({ id: "gpu-length-unknown", severity: "info", title: "GPU clearance not verified", detail: "Card length or case clearance is missing from the data.", slots: ["gpu", "case"] });
      }
    }
  }

  // Cooler
  if (cooler && cpu?.specs.socket && cooler.specs.coolerSockets?.length) {
    if (!mountFits(cpu.specs.socket, cooler.specs.coolerSockets)) {
      push({ id: "cooler-socket", severity: "error", title: "Cooler doesn't fit the CPU socket", detail: `Cooler supports ${cooler.specs.coolerSockets.join(", ")}; the CPU is ${cpu.specs.socket}.`, slots: ["cooler", "cpu"] });
    }
  }
  if (cooler && cs && cooler.specs.coolerType === "air") {
    const h = cooler.specs.heightMm;
    const max = cs.specs.maxCoolerHeightMm;
    if (h && max && h > max) {
      push({ id: "cooler-height", severity: "error", title: "CPU cooler too tall", detail: `The cooler is ${h} mm, the case fits ${max} mm.`, slots: ["cooler", "case"] });
    } else if (!h || !max) {
      push({ id: "cooler-height-unknown", severity: "info", title: "Cooler clearance not verified", detail: "Cooler height or case clearance is missing from the data.", slots: ["cooler", "case"] });
    }
  }
  if (cooler && cs && cooler.specs.coolerType === "aio" && (cooler.specs.radiatorMm ?? 0) >= 280) {
    push({ id: "radiator-check", severity: "info", title: "Check radiator mounting", detail: `Make sure the case has a ${cooler.specs.radiatorMm} mm radiator mount.`, slots: ["cooler", "case"] });
  }
  if (cooler && cpu && !cooler.specs.coolerSockets?.length) {
    push({ id: "cooler-socket-unknown", severity: "info", title: "Cooler mounting not verified", detail: "The cooler's supported sockets aren't listed.", slots: ["cooler", "cpu"] });
  }
  if (cpu && !cooler) {
    push({ id: "no-cooler", severity: "warning", title: "No CPU cooler", detail: "Add a cooler unless the processor ships with one in the box.", slots: ["cooler"] });
  }

  // Power
  const power = estimatePower(parts);
  if (psu?.specs.wattage && power.totalW > 0) {
    const ratio = psu.specs.wattage / power.totalW;
    if (ratio < 1 && !power.guessed) {
      push({ id: "psu-headroom", severity: "error", title: "Power supply too weak", detail: `Estimated peak draw ${power.totalW} W exceeds the ${psu.specs.wattage} W supply.`, slots: ["psu"] });
    } else if (ratio < 1) {
      push({ id: "psu-headroom", severity: "warning", title: "Power supply may be too weak", detail: `Rough estimate ${power.totalW} W (some parts have no power data) on a ${psu.specs.wattage} W supply.`, slots: ["psu"] });
    } else if (ratio < 1.25) {
      push({ id: "psu-headroom", severity: "warning", title: "Little power headroom", detail: `Estimated peak ${power.totalW} W on a ${psu.specs.wattage} W supply; aim for 25–40 % headroom.`, slots: ["psu"] });
    }
    const rec = Math.max(0, ...gpus.map((g) => g.specs.recommendedPsuW ?? 0));
    if (rec && psu.specs.wattage < rec) {
      push({ id: "psu-gpu-rec", severity: "warning", title: "Below the GPU maker's PSU recommendation", detail: `The graphics card recommends ${rec} W.`, slots: ["psu", "gpu"] });
    }
  }
  if (psu && !psu.specs.wattage) {
    push({ id: "psu-unknown", severity: "info", title: "Power supply wattage not verified", detail: "The power supply's wattage isn't listed.", slots: ["psu"] });
  }
  if (psu && cs && /sfx/i.test(cs.specs.psuFormat ?? "") && psu.specs.psuFormat && !/sfx/i.test(psu.specs.psuFormat)) {
    push({ id: "psu-format", severity: "error", title: "Power supply doesn't fit the case", detail: `The case takes ${cs.specs.psuFormat}; this is an ${psu.specs.psuFormat} unit.`, slots: ["psu", "case"] });
  }

  // Storage connectivity
  if (mb && drives.length) {
    const m2 = drives.filter((d) => d.specs.driveForm === "m2").reduce((a, d) => a + qty(d), 0);
    const sata = drives.filter((d) => d.specs.driveForm === "2.5" || d.specs.driveForm === "3.5").reduce((a, d) => a + qty(d), 0);
    if (mb.specs.m2Slots !== undefined && m2 > mb.specs.m2Slots) {
      push({ id: "m2", severity: "error", title: "Not enough M.2 slots", detail: `${m2} M.2 drives, the board has ${mb.specs.m2Slots} slot(s).`, slots: ["storage", "motherboard"] });
    }
    if (mb.specs.sataPorts !== undefined && sata > mb.specs.sataPorts) {
      push({ id: "sata", severity: "error", title: "Not enough SATA ports", detail: `${sata} SATA drives, the board has ${mb.specs.sataPorts} ports. An HBA card would fix this.`, slots: ["storage", "motherboard"] });
    }
  }
  if (cs?.specs.bays35 !== undefined) {
    const big = drives.filter((d) => d.specs.driveForm === "3.5").reduce((a, d) => a + qty(d), 0);
    if (big > cs.specs.bays35) {
      push({ id: "bays35", severity: "error", title: 'Not enough 3.5" drive bays', detail: `${big} drives, the case has ${cs.specs.bays35} bays.`, slots: ["storage", "case"] });
    }
  }

  // Display output
  // When a GPU is essential for this kind and simply not chosen yet, "Build incomplete" covers it.
  if (cpu && gpus.length === 0 && !isEssential("gpu", kind)) {
    if (cpu.specs.igpu === false) {
      if (!headless) {
        push({ id: "display", severity: "error", title: "No display output", detail: "The processor has no integrated graphics; add a graphics card.", slots: ["gpu", "cpu"] });
      } else if (!mb?.specs.videoOut) {
        push({ id: "display", severity: "warning", title: "No display output", detail: "Fine for a headless server, but you'll need remote management (IPMI) or a temporary GPU for setup.", slots: ["gpu", "cpu"] });
      }
    } else if (cpu.specs.igpu === undefined && !headless) {
      push({ id: "display-unknown", severity: "info", title: "Display output not verified", detail: "Not sure whether the processor has integrated graphics.", slots: ["gpu", "cpu"] });
    }
  }

  // Essentials
  const missing = SLOTS.filter((s) => isEssential(s.slot, kind) && !parts.some((p) => p.slot === s.slot)).map((s) => s.slot);
  if (missing.length) {
    const imported = parts.some((p) => p.owned);
    push({
      id: "missing",
      severity: "info",
      title: imported ? "Not everything listed" : "Build incomplete",
      detail: imported
        ? `Add your ${missing.map((s) => SLOT_BY_ID[s].label.toLowerCase()).join(", ")} to check fit and power too.`
        : `Still needed: ${missing.map((s) => SLOT_BY_ID[s].label).join(", ")}.`,
      slots: missing,
    });
  }
  return out;
}

export function checkBuild(build: BuildLike): CompatReport {
  const issues = rules(build);
  const power = estimatePower(build.parts);
  const status: CompatReport["status"] = issues.some((i) => i.severity === "error")
    ? "error"
    : issues.some((i) => i.id === "missing") && !build.parts.some((p) => p.owned)
      ? "incomplete"
      : issues.some((i) => i.severity === "warning")
        ? "warning"
        : "ok";
  return { issues, status, powerW: power.totalW, psuW: first(build.parts, "psu")?.specs.wattage };
}

/** Issues a candidate product would introduce if placed in `slot`. */
export function checkCandidate(build: BuildLike, slot: Slot, specs: NormalizedSpecs, name: string): Issue[] {
  const baseline = new Set(rules(build).map((i) => i.id));
  const candidate: BuildPart = {
    uid: "__candidate__",
    slot,
    productId: -1,
    name,
    image: null,
    price: null,
    shopCount: 0,
    specs,
    quantity: 1,
    addedBy: "user",
    addedAt: "",
  };
  const parts = SLOT_BY_ID[slot].multi ? [...build.parts, candidate] : [...build.parts.filter((p) => p.slot !== slot), candidate];
  return rules({ ...build, parts }).filter(
    (i) => i.severity !== "info" && i.slots.includes(slot) && !baseline.has(i.id.replace("__candidate__", "")) && !baseline.has(i.id),
  );
}
