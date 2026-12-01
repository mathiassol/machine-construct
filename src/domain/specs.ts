import type { FormFactor, NormalizedSpecs, Property, Slot } from "./types";

/** Parse a number out of a property value ("12GB" → 12, 282 → 282, "2,5 Gbit/s" → 2.5). */
export function num(v: unknown): number | undefined {
  if (typeof v === "number") return Number.isFinite(v) ? v : undefined;
  if (typeof v === "string") {
    const m = v.replace(",", ".").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : undefined;
  }
  return undefined;
}

const text = (v: unknown): string | undefined =>
  typeof v === "string" ? v : Array.isArray(v) ? v.join("/") : typeof v === "number" ? String(v) : undefined;

export function normalizeSocket(raw: string): string {
  let s = raw
    .replace(/\b(AMD|Intel)\b/gi, "")
    .replace(/\b(Sokkel|Socket|Sockel)\b/gi, "")
    .replace(/\s+/g, "")
    .toUpperCase();
  s = s.replace(/^LGA/, "");
  if (/^\d{3,4}$/.test(s)) return `LGA${s}`;
  return s;
}

export function normalizeFormFactor(raw: string): FormFactor | undefined {
  const s = raw.toLowerCase();
  if (/e-?atx|utvidet/.test(s)) return "E-ATX";
  if (/ssi[ -]?eeb|\beeb\b/.test(s)) return "SSI-EEB";
  if (/ssi[ -]?ceb|\bceb\b/.test(s)) return "SSI-CEB";
  if (/micro|µatx|matx|m-atx/.test(s)) return "mATX";
  if (/itx/.test(s)) return "ITX";
  if (/atx/.test(s)) return "ATX";
  return undefined;
}

const MEM_RE = /\b(DDR[3-6])\b/i;
const memType = (s?: string) => s?.match(MEM_RE)?.[1]?.toUpperCase();

/** Typical board power for common GPUs (W). Ordered most-specific first. */
const GPU_POWER: [RegExp, number][] = [
  [/rtx\s*5090/i, 575], [/rtx\s*5080/i, 360], [/rtx\s*5070\s*ti/i, 300], [/rtx\s*5070/i, 250],
  [/rtx\s*5060\s*ti/i, 180], [/rtx\s*5060/i, 145], [/rtx\s*5050/i, 130],
  [/rtx\s*4090/i, 450], [/rtx\s*4080/i, 320], [/rtx\s*4070\s*ti/i, 285], [/rtx\s*4070\s*super/i, 220],
  [/rtx\s*4070/i, 200], [/rtx\s*4060\s*ti/i, 165], [/rtx\s*4060/i, 115],
  [/rtx\s*3090/i, 350], [/rtx\s*3080/i, 320], [/rtx\s*3070/i, 220], [/rtx\s*3060/i, 170],
  [/rx\s*9070\s*xt/i, 304], [/rx\s*9070/i, 220], [/rx\s*9060\s*xt/i, 170], [/rx\s*9060/i, 140],
  [/rx\s*7900\s*xtx/i, 355], [/rx\s*7900\s*xt/i, 315], [/rx\s*7900\s*gre/i, 260], [/rx\s*7800\s*xt/i, 263],
  [/rx\s*7700\s*xt/i, 245], [/rx\s*7600/i, 165],
  [/arc\s*b580/i, 190], [/arc\s*b570/i, 150], [/arc\s*a770/i, 225], [/arc\s*a750/i, 225], [/arc\s*a380/i, 75],
  [/rtx\s*pro\s*6000/i, 600], [/rtx\s*a6000|rtx\s*6000\s*ada/i, 300], [/rtx\s*a4000|rtx\s*4000/i, 140],
  [/gt\s*1030/i, 30], [/gtx\s*1650/i, 75],
];

export function gpuPowerFromName(name: string): number | undefined {
  return GPU_POWER.find(([re]) => re.test(name))?.[1];
}

function sockets(raw: string): string[] {
  return raw
    .split(/[/,]/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map(normalizeSocket);
}

/** Convert Norwegian price-site properties (plus name heuristics) to typed specs. */
export function normalizeSpecs(slot: Slot, props: Property[], name: string): NormalizedSpecs {
  const by = new Map(props.map((p) => [p.name.toLowerCase(), p]));
  const get = (...names: string[]) => {
    for (const n of names) {
      const p = by.get(n.toLowerCase());
      if (p) return p;
    }
    return undefined;
  };
  const n = (...names: string[]) => num(get(...names)?.value);
  const t = (...names: string[]) => text(get(...names)?.value);
  const b = (...names: string[]) => {
    const v = get(...names)?.value;
    return typeof v === "boolean" ? v : undefined;
  };
  /** Capacity normalised to GB using the unit or a TB suffix. */
  const gb = (...names: string[]) => {
    const p = get(...names);
    if (!p) return undefined;
    const v = num(p.value);
    if (v === undefined) return undefined;
    const unit = `${p.unit ?? ""} ${typeof p.value === "string" ? p.value : ""}`;
    return /TB/i.test(unit) ? v * 1000 : v;
  };

  const s: NormalizedSpecs = {};
  const nameSocket = name.match(/(?:socket|sokkel)\s*([A-Za-z]*\d{1,4}[A-Za-z]?\d*)/i)?.[1] ?? name.match(/\b(AM[45]|LGA\s?\d{4}|sTR5|SP[356]|TR4)\b/i)?.[1];

  switch (slot) {
    case "cpu": {
      const sock = t("Kontakt");
      s.socket = sock ? normalizeSocket(sock) : nameSocket ? normalizeSocket(nameSocket) : undefined;
      s.tdpW = n("Termisk designeffekt (TDP)");
      s.cores = n("Antall kjerner");
      s.threads = n("Antall tråder");
      const maxGHz = n("Maks frekvens");
      const turbo = n("Frekvens (turbo)");
      s.boostGHz = maxGHz ?? (turbo ? turbo / 1000 : undefined);
      s.igpu = b("Integrert grafikkprosessor");
      const mt = t("Støttede minnetyper") ?? name;
      const types = [...new Set((mt.match(/DDR[3-6]/gi) ?? []).map((m) => m.toUpperCase()))];
      s.memoryTypes = types.length ? types : undefined;
      s.ecc = b("ECC");
      s.boxed = b("I eske");
      break;
    }
    case "motherboard": {
      const sock = t("Kontakt");
      s.socket = sock ? normalizeSocket(sock) : nameSocket ? normalizeSocket(nameSocket) : undefined;
      const ff = t("Formfaktor");
      s.formFactor = ff ? normalizeFormFactor(ff) : normalizeFormFactor(name.match(/mini-?itx|itx|micro-?atx|matx|e-?atx|atx/i)?.[0] ?? "");
      s.memoryType = memType(t("Minnetype")) ?? memType(name);
      s.memorySlots = n("Minneplasser");
      s.maxMemoryGB = gb("Maksimal minnekapasitet");
      s.m2Slots = n("M.2");
      s.sataPorts = n("Antall SATA-porter");
      s.chipset = t("Chipset")?.replace(/\s+/g, " ").trim();
      s.ecc = b("ECC-støtte");
      s.wifi = b("Trådløst nettverk (Wi-Fi)");
      // Board HDMI on consumer boards needs a CPU iGPU; only server boards with a BMC
      // (ASPEED etc.) give video on their own.
      const serverClass =
        /supermicro|asrock\s*rack|ipmi|\bws\b|server/i.test(name) ||
        /\b(C\d{3}|W\d{3})\b|epyc|xeon/i.test(s.chipset ?? "") ||
        /^(LGA(3647|4189|4677|4094)|SP\d|STR5|TR4|STRX4)$/.test(s.socket ?? "");
      s.videoOut = serverClass && b("Integrert grafikkort") !== false ? true : undefined;
      break;
    }
    case "memory": {
      s.memoryType = memType(t("Minnetype")) ?? memType(name);
      const speed = t("Minnehastighet") ?? name;
      const m = speed.match(/(\d{4,5})\s*(MHz|MT)/i) ?? speed.match(/DDR\d-(\d{4,5})/i);
      s.speedMTs = m ? Number(m[1]) : undefined;
      s.capacityGB = gb("Lagringskapasitet") ?? num(name.match(/(\d+)\s*GB/i)?.[1]);
      s.modules = n("Antall moduler") ?? num(name.match(/(\d)\s*x\s*\d+\s*GB/i)?.[1]);
      s.casLatency = n("CAS-latens");
      s.ecc = b("ECC");
      s.registered = /rdimm|registered|reg\.?\s*ecc/i.test(name) || undefined;
      break;
    }
    case "gpu": {
      s.lengthMm = n("Lengde");
      s.slotsWide = n("Antall slots");
      s.vramGB = gb("Minnekapasitet") ?? num(name.match(/(\d+)\s*GB/i)?.[1]);
      s.recommendedPsuW = n("Påkrevd strømforsyning");
      s.tdpW = n("Strømforbruk", "Strømforbruk (drift)") ?? gpuPowerFromName(`${t("Grafikprocessor") ?? ""} ${name}`);
      break;
    }
    case "psu": {
      s.wattage = n("Effekt") ?? num(name.match(/(\d{3,4})\s*W\b/i)?.[1]);
      s.psuFormat = t("PSU-format");
      s.efficiency = t("80-plus-sertifisering");
      s.modular = b("Modulært");
      break;
    }
    case "case": {
      const sup = get("Hovedkort som støttes")?.value;
      const list = Array.isArray(sup) ? sup.map(String) : typeof sup === "string" ? sup.split("/") : [];
      const ffs = [...new Set(list.map(normalizeFormFactor).filter((x): x is FormFactor => !!x))];
      s.supportedFormFactors = ffs.length ? ffs : undefined;
      s.maxGpuLengthMm = n("Maks GPU-lengde");
      s.maxCoolerHeightMm = n("Maksimal høyde CPU-kjøler");
      s.psuFormat = t("PSU-format");
      s.caseType = t("Type kabinett");
      const b35 = (n("3,5 plasser (Interne/skjulte)") ?? 0) + (n("3,5 plasser (Eksterne/synlige)") ?? 0);
      const b25 = n("2,5 plasser (Interne/skjulte)") ?? 0;
      s.bays35 = get("3,5 plasser (Interne/skjulte)", "3,5 plasser (Eksterne/synlige)") ? b35 : undefined;
      s.bays25 = get("2,5 plasser (Interne/skjulte)") ? b25 : undefined;
      break;
    }
    case "cooler": {
      const typ = `${t("Typ") ?? ""} ${t("Funksjoner") ?? ""} ${name}`;
      const isAio = /komplette system|pumpe|liquid|vannkjøl|aio|\b(240|280|360|420)\b/i.test(typ);
      s.coolerType = isAio ? "aio" : "air";
      const sock = t("Kontakt");
      s.coolerSockets = sock ? sockets(sock) : undefined;
      if (isAio) {
        const fans = n("Antall vifteplasser", "Medfølgende vifter");
        const size = n("Viftestørrelse");
        s.radiatorMm = fans && size ? fans * size : num(name.match(/\b(120|140|240|280|360|420)\b/)?.[1]);
      } else {
        s.heightMm = n("Høyde");
      }
      s.tdpW = n("Maks TDP", "Kjølekapasitet");
      break;
    }
    case "storage": {
      const iface = `${t("Grensesnitt") ?? ""} ${t("Tilkobling") ?? ""}`;
      const ff = `${t("Formfaktor") ?? ""} ${t("M.2 formfaktor") ?? ""}`;
      s.nvme = /nvme/i.test(iface + name) || undefined;
      s.driveForm = /m\.2/i.test(ff + iface) ? "m2" : /3[.,]5/.test(ff) ? "3.5" : /2[.,]5/.test(ff) ? "2.5" : undefined;
      const gen = iface.match(/gen\s*(\d)/i) ?? name.match(/pcie\s*(\d)\.0/i);
      s.pcieGen = gen ? Number(gen[1]) : undefined;
      s.capacityGB = gb("Lagringskapasitet");
      s.readMBs = n("Lesehastighet (Maksimalt)");
      s.writeMBs = n("Skrivehastighet (Maksimalt)");
      s.randomReadIops = n("Tilfeldig lesing 4KB");
      s.randomWriteIops = n("Tilfeldig skriving 4KB");
      s.dram = b("Cache") ?? (n("Cache-størrelse") ? true : undefined);
      s.flashType = t("Flashminnetype");
      s.tbw = n("TBW (skrevet terabyte)");
      s.rpm = n("Rotasjonshastighet");
      s.recording = t("Innspillingsteknologi");
      break;
    }
    default:
      break;
  }
  // Drop undefined keys for compact snapshots.
  return Object.fromEntries(Object.entries(s).filter(([, v]) => v !== undefined)) as NormalizedSpecs;
}
