import { budgetSummary, partTotal } from "@/domain/budget";
import { SLOT_BY_ID } from "@/domain/categories";
import { checkBuild } from "@/domain/compat";
import type { Build, NormalizedSpecs } from "@/domain/types";
import { kr } from "@/lib/format";

const SPEC_LABELS: Partial<Record<keyof NormalizedSpecs, (v: never) => string>> = {
  socket: (v: string) => v,
  formFactor: (v: string) => v,
  memoryType: (v: string) => v,
  tdpW: (v: number) => `${v} W`,
  cores: (v: number) => `${v} cores`,
  capacityGB: (v: number) => (v >= 1000 ? `${v / 1000} TB` : `${v} GB`),
  modules: (v: number) => `${v} modules`,
  speedMTs: (v: number) => `${v} MT/s`,
  casLatency: (v: number) => `CL${v}`,
  vramGB: (v: number) => `${v} GB VRAM`,
  lengthMm: (v: number) => `${v} mm long`,
  wattage: (v: number) => `${v} W`,
  maxGpuLengthMm: (v: number) => `GPU ≤${v} mm`,
  maxCoolerHeightMm: (v: number) => `cooler ≤${v} mm`,
  coolerType: (v: string) => v,
  heightMm: (v: number) => `${v} mm tall`,
  radiatorMm: (v: number) => `${v} mm radiator`,
  driveForm: (v: string) => v,
  nvme: (v: boolean) => (v ? "NVMe" : ""),
  randomReadIops: (v: number) => `${Math.round(v / 1000)}k IOPS rnd read`,
  memorySlots: (v: number) => `${v} DIMM slots`,
  m2Slots: (v: number) => `${v}× M.2`,
  igpu: (v: boolean) => (v ? "iGPU" : "no iGPU"),
  recording: (v: string) => v,
};

export function specLine(specs: NormalizedSpecs): string {
  return (Object.keys(SPEC_LABELS) as (keyof NormalizedSpecs)[])
    .filter((k) => specs[k] !== undefined)
    .map((k) => (SPEC_LABELS[k] as (v: unknown) => string)(specs[k]))
    .filter(Boolean)
    .join(", ");
}

/** Compact, hidden context block sent with each user turn. */
export function buildSnapshot(build: Build, now: Date = new Date()): string {
  const b = budgetSummary(build);
  const report = checkBuild(build);
  const lines: string[] = ["<build_state>"];
  lines.push(`today: ${now.toISOString().slice(0, 10)}`);
  lines.push(`build: "${build.name}" — ${build.kind}${build.useCase ? ` — use case: ${build.useCase}` : ""}`);
  const owned = build.parts.some((p) => p.owned);
  if (owned) {
    lines.push(
      "upgrade build: parts marked (owned) are already in the user's computer and cost nothing; spend counts only new parts. Rank upgrades by real-world gain per krone for the use case, mind bottlenecks and platform limits (socket, memory type, PSU, case clearance). Replacing an owned part = add the new part (it replaces the owned one in single slots; remove_part an owned kit/drive you replace in multi slots).",
    );
  }
  if (b.noBudget) {
    lines.push(`budget: none set (open) — suggest good-value options with prices; spent so far ${kr(b.total)}`);
  } else {
    lines.push(
      `budget: target ${kr(b.target)}${b.max ? `, max ${kr(b.max)}` : ""} (${build.budget.flexibility}); spent ${kr(b.total)}; ${b.remaining >= 0 ? `remaining ${kr(b.remaining)}` : `over target by ${kr(-b.remaining)}`}`,
    );
    const alloc = b.perSlot.filter((s) => s.planned > 0).map((s) => `${s.slot} ${kr(s.planned)}`);
    if (alloc.length && !owned) lines.push(`allocation guide: ${alloc.join(", ")}`);
  }
  if (build.targets.length) lines.push(`targets: ${build.targets.map((t) => `[${t.priority}]${t.slot ? ` ${t.slot}:` : ""} ${t.text}`).join("; ")}`);
  if (build.notes.length) lines.push(`notes: ${build.notes.map((n) => `${n.slot ? `${n.slot}: ` : ""}${n.text}`).join("; ")}`);
  lines.push("parts:");
  if (!build.parts.length) lines.push("  (none yet)");
  for (const p of build.parts) {
    const q = p.quantity > 1 ? ` ×${p.quantity}` : "";
    const id = p.productId ? `id ${p.productId}` : "not in catalog";
    const price = p.owned
      ? `(owned${p.price != null ? `, ~${kr(partTotal(p))} new today` : ""})`
      : `${p.price != null ? kr(partTotal(p)) : "no price"}${p.bestShop ? ` at ${p.bestShop}${p.shopChosen ? " (chosen shop)" : ""}` : ""}${p.inStock === false ? " (not in stock)" : ""}`;
    lines.push(`  - ${SLOT_BY_ID[p.slot].short}: ${p.name} (${id})${q} — ${price} — ${specLine(p.specs) || "specs unknown"}`);
  }
  if (build.guide) {
    const g = build.guide;
    const cur = g.steps[g.progress.step];
    lines.push(`build guide: ${g.steps.length} steps (${g.setup.os}); the user is on step ${g.progress.step + 1}${cur ? ` "${cur.title}"` : ""}, ${g.progress.done.length} done`);
  }
  lines.push(`power: ~${report.powerW} W estimated peak${report.psuW ? ` on a ${report.psuW} W PSU` : ""}`);
  lines.push(`compatibility: ${report.status}`);
  for (const i of report.issues) lines.push(`  [${i.severity}] ${i.title} — ${i.detail}`);
  lines.push(
    "reply_style: side chat — at most 3 short sentences (about 60 words), no headings; never list the parts you picked or changed (the workspace shows them with your reasons); use a visual for detail.",
  );
  lines.push("</build_state>");
  return lines.join("\n");
}
