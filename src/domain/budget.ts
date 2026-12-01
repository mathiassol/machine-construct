import type { Budget, BuildKind, BuildPart, Slot } from "./types";

export const DEFAULT_ALLOCATION: Record<BuildKind, Partial<Record<Slot, number>>> = {
  gaming: { gpu: 0.38, cpu: 0.17, motherboard: 0.1, memory: 0.08, storage: 0.08, psu: 0.07, case: 0.06, cooler: 0.04, fans: 0.02 },
  workstation: { cpu: 0.26, gpu: 0.24, memory: 0.14, motherboard: 0.11, storage: 0.1, psu: 0.06, case: 0.05, cooler: 0.04 },
  server: { cpu: 0.28, memory: 0.22, motherboard: 0.16, storage: 0.16, psu: 0.06, case: 0.06, cooler: 0.03, network: 0.03 },
  nas: { storage: 0.45, motherboard: 0.12, cpu: 0.12, memory: 0.08, case: 0.1, psu: 0.07, network: 0.03, cooler: 0.03 },
  office: { cpu: 0.22, motherboard: 0.14, memory: 0.12, storage: 0.14, case: 0.12, psu: 0.1, cooler: 0.06, gpu: 0.1 },
  custom: { gpu: 0.38, cpu: 0.17, motherboard: 0.1, memory: 0.08, storage: 0.08, psu: 0.07, case: 0.06, cooler: 0.04, fans: 0.02 },
};

export const partTotal = (p: BuildPart) => (p.price ?? 0) * Math.max(1, p.quantity);
/** What the user still has to buy: parts already in their computer cost nothing. */
export const spendOf = (p: BuildPart) => (p.owned ? 0 : partTotal(p));

export interface BudgetSummary {
  total: number;
  target: number;
  max?: number;
  remaining: number;
  overBy: number;
  /** No fixed budget (target 0). */
  noBudget: boolean;
  /** Market value of parts already owned. */
  ownedValue: number;
  perSlot: { slot: Slot; planned: number; actual: number }[];
}

export function budgetSummary(build: { kind: BuildKind; parts: BuildPart[]; budget: Budget }): BudgetSummary {
  const { target, max } = build.budget;
  const total = build.parts.reduce((a, p) => a + spendOf(p), 0);
  const ownedValue = build.parts.filter((p) => p.owned).reduce((a, p) => a + partTotal(p), 0);
  const noBudget = !(target > 0);
  const alloc = build.budget.allocation ?? DEFAULT_ALLOCATION[build.kind];
  const sum = Object.values(alloc).reduce((a, b) => a + (b ?? 0), 0) || 1;
  const slots = new Set<Slot>([...(Object.keys(alloc) as Slot[]), ...build.parts.map((p) => p.slot)]);
  const perSlot = [...slots].map((slot) => ({
    slot,
    planned: noBudget ? 0 : Math.round(((alloc[slot] ?? 0) / sum) * target),
    actual: build.parts.filter((p) => p.slot === slot).reduce((a, p) => a + spendOf(p), 0),
  }));
  perSlot.sort((a, b) => b.planned - a.planned || b.actual - a.actual);
  return {
    total,
    target,
    max,
    noBudget,
    ownedValue,
    remaining: noBudget ? 0 : target - total,
    overBy: noBudget && !max ? 0 : Math.max(0, total - (max ?? target)),
    perSlot,
  };
}
