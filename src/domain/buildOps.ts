import { SLOT_BY_ID } from "./categories";
import { partTotal } from "./budget";
import type { Budget, Build, BuildKind, BuildPart } from "./types";

export interface BuildDraft {
  name: string;
  kind: BuildKind;
  useCase: string;
  budget: Budget;
}

export function uid(prefix = ""): string {
  const rand = crypto.getRandomValues(new Uint8Array(9));
  const s = Array.from(rand, (b) => "abcdefghijklmnopqrstuvwxyz0123456789"[b % 36]).join("");
  return `${prefix}${s}`;
}

export const nowIso = () => new Date().toISOString();

export function newBuild(draft: BuildDraft): Build {
  const now = nowIso();
  return {
    schemaVersion: 1,
    id: uid("b_"),
    name: draft.name.trim() || "Untitled build",
    kind: draft.kind,
    useCase: draft.useCase,
    budget: draft.budget,
    targets: [],
    notes: [],
    parts: [],
    visuals: [],
    conversation: { api: [], display: [] },
    createdAt: now,
    updatedAt: now,
  };
}

/** Add a part: single slots are replaced, a repeated product in a multi slot stacks quantity. */
export function addPart(build: Build, part: BuildPart): Build {
  const def = SLOT_BY_ID[part.slot];
  let parts: BuildPart[];
  if (!def.multi) {
    parts = [...build.parts.filter((p) => p.slot !== part.slot), part];
  } else {
    const existing = build.parts.find((p) => p.slot === part.slot && p.productId === part.productId);
    parts = existing
      ? build.parts.map((p) => (p === existing ? { ...p, quantity: p.quantity + Math.max(1, part.quantity) } : p))
      : [...build.parts, part];
  }
  return { ...build, parts, updatedAt: nowIso() };
}

export function removePart(build: Build, partUid: string): Build {
  return { ...build, parts: build.parts.filter((p) => p.uid !== partUid), updatedAt: nowIso() };
}

export function setQuantity(build: Build, partUid: string, quantity: number): Build {
  if (quantity <= 0) return removePart(build, partUid);
  return {
    ...build,
    parts: build.parts.map((p) => (p.uid === partUid ? { ...p, quantity: Math.min(64, Math.round(quantity)) } : p)),
    updatedAt: nowIso(),
  };
}

export const buildTotal = (b: Pick<Build, "parts">) => b.parts.reduce((a, p) => a + partTotal(p), 0);
