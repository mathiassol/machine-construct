import { create } from "zustand";
import { SLOT_BY_ID } from "@/domain/categories";
import { checkCandidate, type Issue } from "@/domain/compat";
import { normalizeSpecs } from "@/domain/specs";
import type { NormalizedSpecs, Offer, ProductSummary, Slot } from "@/domain/types";
import { getBridge, getProduct } from "@/lib/bridge";
import { useBuilds } from "./builds";

export type Tab = "parts" | "budget" | "insights" | "targets" | "guide";

export interface SearchResult extends ProductSummary {
  fit: "pending" | "ok" | "issues" | "unknown";
  issues: Issue[];
  specs?: NormalizedSpecs;
  offers?: Offer[];
}

export interface PickerState {
  open: boolean;
  slot: Slot;
  query: string;
  results: SearchResult[];
  loading: boolean;
  error: string | null;
  by: "user" | "assistant";
  /** product id the assistant is pointing at (pulses in the list) */
  focusId: number | null;
  seq: number;
}

interface UIState {
  sidebarCollapsed: boolean;
  chatOpen: boolean;
  tab: Tab;
  picker: PickerState;
  overlayVisualId: string | null;
  highlights: Record<string, number>;
  wizardOpen: boolean;
  settingsOpen: boolean;
  paletteOpen: boolean;
  /** Build waiting for delete confirmation. */
  deleteId: string | null;
  /** Title bar the running window uses (set at startup). */
  chrome: { custom: boolean; platform: "windows" | "macos" | "linux" } | null;
  /** Builds whose guide is being written right now. */
  guidePending: Record<string, boolean>;
  setGuidePending(buildId: string, on: boolean): void;
  askDelete(id: string | null): void;
  setTab(tab: Tab): void;
  toggleSidebar(): void;
  setChatOpen(open: boolean): void;
  openPicker(slot: Slot, opts?: { query?: string; by?: "user" | "assistant" }): Promise<SearchResult[]>;
  closePicker(): void;
  setPickerFocus(id: number | null): void;
  showVisual(id: string | null): void;
  flash(key: string): void;
  setWizardOpen(open: boolean): void;
  setSettingsOpen(open: boolean): void;
  setPaletteOpen(open: boolean): void;
}

export const useUI = create<UIState>()((set, get) => ({
  sidebarCollapsed: false,
  chatOpen: true,
  tab: "parts",
  picker: { open: false, slot: "cpu", query: "", results: [], loading: false, error: null, by: "user", focusId: null, seq: 0 },
  overlayVisualId: null,
  highlights: {},
  wizardOpen: false,
  settingsOpen: false,
  paletteOpen: false,
  deleteId: null,
  chrome: null,
  guidePending: {},
  setGuidePending: (id, on) => set((s) => ({ guidePending: { ...s.guidePending, [id]: on } })),

  askDelete: (deleteId) => set({ deleteId }),
  setTab: (tab) => set({ tab }),
  toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
  setChatOpen: (chatOpen) => set({ chatOpen }),

  async openPicker(slot, opts = {}) {
    const def = SLOT_BY_ID[slot];
    const query = (opts.query ?? "").trim() || def.defaultQuery;
    const seq = get().picker.seq + 1;
    set({
      tab: "parts",
      picker: { open: true, slot, query, results: [], loading: true, error: null, by: opts.by ?? "user", focusId: null, seq },
    });
    const current = () => get().picker.seq === seq;
    try {
      const bridge = await getBridge();
      const items = await bridge.search(query, def.categoryIds, 24);
      if (!current()) return [];
      const results: SearchResult[] = items.map((i) => ({ ...i, fit: "pending", issues: [] }));
      set((s) => ({ picker: { ...s.picker, results, loading: false } }));
      void fitCheck(slot, results, current);
      return results;
    } catch (e) {
      if (current()) set((s) => ({ picker: { ...s.picker, loading: false, error: String(e instanceof Error ? e.message : e) } }));
      throw e;
    }
  },

  closePicker: () => set((s) => ({ picker: { ...s.picker, open: false, focusId: null } })),
  setPickerFocus: (focusId) => set((s) => ({ picker: { ...s.picker, focusId } })),
  showVisual: (overlayVisualId) => set({ overlayVisualId }),
  flash(key) {
    const t = Date.now();
    set((s) => ({ highlights: { ...s.highlights, [key]: t } }));
    setTimeout(() => {
      set((s) => {
        if (s.highlights[key] !== t) return s;
        const h = { ...s.highlights };
        delete h[key];
        return { highlights: h };
      });
    }, 2600);
  },
  setWizardOpen: (wizardOpen) => set({ wizardOpen }),
  setSettingsOpen: (settingsOpen) => set({ settingsOpen }),
  setPaletteOpen: (paletteOpen) => set({ paletteOpen }),
}));

/** Fetch specs for the first results and check them against the active build. */
async function fitCheck(slot: Slot, items: SearchResult[], current: () => boolean) {
  await Promise.all(
    items.map(async (item) => {
      try {
        const detail = await getProduct(item.id);
        const specs = normalizeSpecs(slot, detail.properties, detail.summary.name);
        const st = useBuilds.getState();
        const build = st.activeId ? st.builds[st.activeId] : undefined;
        const issues = build ? checkCandidate(build, slot, specs, item.name) : [];
        if (!current()) return;
        patch(item.id, { specs, offers: detail.offers, issues, fit: issues.length ? "issues" : "ok" });
      } catch {
        if (current()) patch(item.id, { fit: "unknown" });
      }
    }),
  );
}

function patch(id: number, p: Partial<SearchResult>) {
  useUI.setState((s) => ({
    picker: { ...s.picker, results: s.picker.results.map((r) => (r.id === id ? { ...r, ...p } : r)) },
  }));
}

// A different build on screen: anything open belonged to the previous one.
useBuilds.subscribe((s, prev) => {
  if (s.activeId !== prev.activeId) {
    useUI.setState((u) => ({ picker: { ...u.picker, open: false, focusId: null, seq: u.picker.seq + 1 }, overlayVisualId: null }));
  }
});

export const isOnScreen = (buildId: string) => useBuilds.getState().activeId === buildId;
