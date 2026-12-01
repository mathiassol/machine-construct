import type { BuildPart } from "./types";

export interface PowerEstimate {
  totalW: number;
  /** True when CPU or GPU draw had to be guessed (no wattage data). */
  guessed: boolean;
  items: { label: string; watts: number }[];
}

/** Rough peak draw estimate used for PSU sizing. */
export function estimatePower(parts: BuildPart[]): PowerEstimate {
  const items: PowerEstimate["items"] = [];
  const add = (label: string, watts: number) => {
    if (watts > 0) items.push({ label, watts: Math.round(watts) });
  };
  let hasBoard = false;
  let guessed = false;
  for (const p of parts) {
    const q = Math.max(1, p.quantity);
    switch (p.slot) {
      case "cpu":
        if (p.specs.tdpW === undefined) guessed = true;
        // Sustained boost draw is typically ~35% above rated TDP.
        add("CPU", (p.specs.tdpW ?? 105) * 1.35 * q);
        break;
      case "gpu":
        if (p.specs.tdpW === undefined && p.specs.recommendedPsuW === undefined) guessed = true;
        add(q > 1 ? `GPU ×${q}` : "GPU", (p.specs.tdpW ?? (p.specs.recommendedPsuW ? p.specs.recommendedPsuW * 0.4 : 200)) * q);
        break;
      case "motherboard":
        hasBoard = true;
        add("Motherboard", 50);
        break;
      case "memory":
        add("Memory", 5 * (p.specs.modules ?? 1) * q);
        break;
      case "storage":
        add("Storage", (p.specs.driveForm === "3.5" ? 9 : 7) * q);
        break;
      case "cooler":
        add("Cooling", p.specs.coolerType === "aio" ? 12 : 4);
        break;
      case "fans":
        add("Fans", 3 * q);
        break;
      case "network":
        add("Network", 10 * q);
        break;
      default:
        break;
    }
  }
  if (!hasBoard && parts.some((p) => p.slot === "cpu")) add("Motherboard", 50);
  // Merge duplicate labels (e.g. several storage drives).
  const merged = new Map<string, number>();
  for (const i of items) merged.set(i.label, (merged.get(i.label) ?? 0) + i.watts);
  const out = [...merged].map(([label, watts]) => ({ label, watts }));
  return { totalW: out.reduce((a, i) => a + i.watts, 0), items: out, guessed };
}
