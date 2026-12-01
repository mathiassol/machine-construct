import type { BuildKind, Slot } from "./types";

export interface SlotDef {
  slot: Slot;
  label: string;
  short: string;
  categoryIds: string[];
  multi: boolean;
  /** Search terms used when the picker opens without a query. */
  defaultQuery: string;
  essentialFor: BuildKind[] | "all";
}

const ALL: BuildKind[] = ["gaming", "workstation", "server", "nas", "office", "custom"];

export const SLOTS: SlotDef[] = [
  { slot: "cpu", label: "Processor", short: "CPU", categoryIds: ["500"], multi: false, defaultQuery: "prosessor", essentialFor: "all" },
  { slot: "motherboard", label: "Motherboard", short: "Board", categoryIds: ["1320"], multi: false, defaultQuery: "hovedkort", essentialFor: "all" },
  { slot: "memory", label: "Memory", short: "RAM", categoryIds: ["2256"], multi: true, defaultQuery: "ddr5", essentialFor: "all" },
  { slot: "gpu", label: "Graphics card", short: "GPU", categoryIds: ["350"], multi: true, defaultQuery: "skjermkort", essentialFor: ["gaming", "workstation"] },
  { slot: "storage", label: "Storage", short: "Storage", categoryIds: ["893", "358"], multi: true, defaultQuery: "nvme ssd", essentialFor: "all" },
  { slot: "cooler", label: "CPU cooler", short: "Cooler", categoryIds: ["369", "1054"], multi: false, defaultQuery: "cpu kjøler", essentialFor: "all" },
  { slot: "case", label: "Case", short: "Case", categoryIds: ["335"], multi: false, defaultQuery: "kabinett", essentialFor: "all" },
  { slot: "psu", label: "Power supply", short: "PSU", categoryIds: ["436"], multi: false, defaultQuery: "strømforsyning", essentialFor: "all" },
  { slot: "fans", label: "Case fans", short: "Fans", categoryIds: ["370"], multi: true, defaultQuery: "vifte 120mm", essentialFor: [] },
  { slot: "network", label: "Network card", short: "NIC", categoryIds: ["385"], multi: true, defaultQuery: "nettverkskort", essentialFor: [] },
  { slot: "other", label: "Other", short: "Other", categoryIds: [], multi: true, defaultQuery: "", essentialFor: [] },
];

export const SLOT_BY_ID: Record<Slot, SlotDef> = Object.fromEntries(SLOTS.map((s) => [s.slot, s])) as Record<
  Slot,
  SlotDef
>;

export function slotForCategory(categoryId: string | null | undefined): Slot | undefined {
  if (!categoryId) return undefined;
  return SLOTS.find((s) => s.categoryIds.includes(categoryId))?.slot;
}

export function isEssential(slot: Slot, kind: BuildKind): boolean {
  const e = SLOT_BY_ID[slot].essentialFor;
  return e === "all" ? ALL.includes(kind) : e.includes(kind);
}

export const KIND_LABEL: Record<BuildKind, string> = {
  gaming: "Gaming PC",
  workstation: "Workstation",
  server: "Server",
  nas: "NAS / Home server",
  office: "Office / HTPC",
  custom: "Custom",
};
