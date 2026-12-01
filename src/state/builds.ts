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

/** Fill fields that older/partial files may lack. */
function migrate(raw: Build): Build {
  return {
    ...raw,
    schemaVersion: 1,
    kind: raw.kind ?? "custom",
    useCase: raw.useCase ?? "",
    budget: raw.budget ?? { target: 0, flexibility: "flexible" },
    targets: raw.targets ?? [],
    notes: raw.notes ?? [],
    parts: raw.parts ?? [],
    visuals: raw.visuals ?? [],
    conversation: raw.conversation ?? { api: [], display: [] },
    createdAt: raw.createdAt ?? raw.updatedAt ?? nowIso(),
    updatedAt: raw.updatedAt ?? nowIso(),
  };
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
