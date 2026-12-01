import { create } from "zustand";
import { produce, type Draft } from "immer";
import { addPart as addPartOp, newBuild, nowIso, removePart as removePartOp, setQuantity as setQuantityOp, type BuildDraft } from "@/domain/buildOps";
import type { Build, BuildPart } from "@/domain/types";
import { getBridge } from "@/lib/bridge";

interface BuildsState {
  builds: Record<string, Build>;
  order: string[];
  activeId: string | null;
  loaded: boolean;
  load(): Promise<void>;
  create(draft: BuildDraft): string;
  update(id: string, recipe: (draft: Draft<Build>) => void): void;
  replace(id: string, fn: (b: Build) => Build): void;
  addPart(id: string, part: BuildPart): void;
  removePart(id: string, partUid: string): void;
  setQuantity(id: string, partUid: string, quantity: number): void;
  remove(id: string): Promise<void>;
  duplicate(id: string): string | null;
  setActive(id: string | null): void;
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();

function scheduleSave(id: string) {
  clearTimeout(timers.get(id));
  timers.set(
    id,
    setTimeout(async () => {
      timers.delete(id);
      const build = useBuilds.getState().builds[id];
      if (!build) return;
      try {
        await (await getBridge()).saveBuild(build);
      } catch (e) {
        console.error("save failed", e);
      }
    }, 400),
  );
}

const arr = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v.filter((x) => x && typeof x === "object") as T[]) : []);
const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const KINDS = ["gaming", "workstation", "server", "nas", "office", "custom"];
const FLEX = ["strict", "flexible", "open"];

/** Repair fields that older or partially written files may lack, at every level the UI reads. */
export function migrate(raw: Build): Build {
  const b = raw as Partial<Build> & { id: string };
  const budget = (b.budget ?? {}) as Partial<Build["budget"]>;
  const conv = (b.conversation ?? {}) as Partial<Build["conversation"]>;
  const now = nowIso();
  return {
    schemaVersion: 1,
    id: b.id,
    name: typeof b.name === "string" && b.name ? b.name : "Untitled build",
    kind: KINDS.includes(b.kind as string) ? (b.kind as Build["kind"]) : "custom",
    useCase: typeof b.useCase === "string" ? b.useCase : "",
    budget: {
      target: typeof budget.target === "number" ? budget.target : 0,
      max: typeof budget.max === "number" ? budget.max : undefined,
      flexibility: FLEX.includes(budget.flexibility as string) ? (budget.flexibility as Build["budget"]["flexibility"]) : "flexible",
      allocation: budget.allocation && typeof budget.allocation === "object" ? budget.allocation : undefined,
    },
    targets: arr<Build["targets"][number]>(b.targets).filter((t) => typeof t.text === "string"),
    notes: arr<Build["notes"][number]>(b.notes).filter((n) => typeof n.text === "string"),
    parts: arr<BuildPart>(b.parts)
      .filter((p) => typeof p.slot === "string" && typeof p.name === "string")
      .map((p) => ({
        ...p,
        uid: typeof p.uid === "string" ? p.uid : `p_${Math.random().toString(36).slice(2, 11)}`,
        productId: typeof p.productId === "number" ? p.productId : 0,
        image: p.image ?? null,
        price: typeof p.price === "number" ? p.price : null,
        shopCount: typeof p.shopCount === "number" ? p.shopCount : 0,
        specs: p.specs && typeof p.specs === "object" ? p.specs : {},
        quantity: typeof p.quantity === "number" && p.quantity >= 1 ? p.quantity : 1,
        addedBy: p.addedBy === "assistant" ? "assistant" : "user",
        addedAt: p.addedAt ?? now,
      })),
    visuals: arr<Build["visuals"][number]>(b.visuals).filter((v) => typeof v.type === "string"),
    conversation: {
      api: Array.isArray(conv.api) ? conv.api : [],
      display: arr<Build["conversation"]["display"][number]>(conv.display),
      ...(typeof conv.cli?.sessionId === "string" ? { cli: { sessionId: conv.cli.sessionId } } : {}),
    },
    ...migrateGuide(b),
    createdAt: b.createdAt ?? b.updatedAt ?? now,
    updatedAt: b.updatedAt ?? now,
  };
}

function migrateGuide(b: Partial<Build>): Pick<Build, "guide" | "guideSetup"> {
  const out: Pick<Build, "guide" | "guideSetup"> = {};
  const s = b.guideSetup;
  if (s && typeof s === "object" && typeof s.os === "string") out.guideSetup = { mode: s.mode === "upgrade" ? "upgrade" : "new", os: s.os, experience: s.experience ?? "some", extras: strs(s.extras), notes: typeof s.notes === "string" ? s.notes : "" };
  const g = b.guide;
  if (g && typeof g === "object" && Array.isArray(g.steps) && g.steps.length) {
    const steps = g.steps.filter((x) => x && typeof x.title === "string" && typeof x.action === "string" && Array.isArray(x.body));
    if (steps.length) {
      const pr = (g.progress ?? {}) as Partial<NonNullable<Build["guide"]>["progress"]>;
      out.guide = {
        ...g,
        setup: g.setup ?? out.guideSetup ?? { mode: "new", os: "later", experience: "some", extras: [], notes: "" },
        tools: strs(g.tools),
        steps,
        progress: { step: Math.min(typeof pr.step === "number" ? pr.step : 0, steps.length - 1), done: strs(pr.done), checks: strs(pr.checks) },
      };
    }
  }
  return out;
}

const sortOrder = (builds: Record<string, Build>) =>
  Object.values(builds)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .map((b) => b.id);

export const useBuilds = create<BuildsState>()((set, get) => {
  const commit = (id: string, next: Build) => {
    set((s) => ({ builds: { ...s.builds, [id]: next } }));
    scheduleSave(id);
  };

  return {
    builds: {},
    order: [],
    activeId: null,
    loaded: false,

    async load() {
      const list = await (await getBridge()).listBuilds();
      const builds = Object.fromEntries(list.map((b) => [b.id, migrate(b)]));
      set({ builds, order: sortOrder(builds), loaded: true });
    },

    create(draft) {
      const b = newBuild(draft);
      set((s) => ({ builds: { ...s.builds, [b.id]: b }, order: [b.id, ...s.order], activeId: b.id }));
      scheduleSave(b.id);
      return b.id;
    },

    update(id, recipe) {
      const cur = get().builds[id];
      if (!cur) return;
      commit(
        id,
        produce(cur, (d) => {
          recipe(d);
          d.updatedAt = nowIso();
        }),
      );
    },

    replace(id, fn) {
      const cur = get().builds[id];
      if (cur) commit(id, fn(cur));
    },

    addPart(id, part) {
      get().replace(id, (b) => addPartOp(b, part));
    },

    removePart(id, partUid) {
      get().replace(id, (b) => removePartOp(b, partUid));
    },

    setQuantity(id, partUid, quantity) {
      get().replace(id, (b) => setQuantityOp(b, partUid, quantity));
    },

    async remove(id) {
      clearTimeout(timers.get(id));
      set((s) => {
        const builds = { ...s.builds };
        delete builds[id];
        return { builds, order: s.order.filter((o) => o !== id), activeId: s.activeId === id ? null : s.activeId };
      });
      await (await getBridge()).deleteBuild(id);
    },

    duplicate(id) {
      const cur = get().builds[id];
      if (!cur) return null;
      const copy = newBuild({ name: `${cur.name} (copy)`, kind: cur.kind, useCase: cur.useCase, budget: cur.budget });
      const b: Build = { ...copy, parts: cur.parts, targets: cur.targets, notes: cur.notes };
      set((s) => ({ builds: { ...s.builds, [b.id]: b }, order: [b.id, ...s.order] }));
      scheduleSave(b.id);
      return b.id;
    },

    setActive(id) {
      set({ activeId: id });
    },
  };
});

export const useActiveBuild = () => useBuilds((s) => (s.activeId ? s.builds[s.activeId] : undefined));
