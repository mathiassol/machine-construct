import type { Build, HistoryPoint, ProductDetail, ProductSummary, SaleEvent } from "@/domain/types";

export type HistoryRange = "ThreeMonths" | "SixMonths" | "OneYear" | "TwoYear" | "All";

export interface Settings {
  /** "subscription" runs the user's own Claude Code; "api" uses their API key. */
  provider?: "api" | "subscription";
  apiKey?: string;
  depth?: "quick" | "balanced" | "thorough";
  theme?: "dark" | "light" | "system";
  onboarded?: boolean;
  /** Use the operating system's title bar instead of the app's (applies after restart). */
  nativeTitlebar?: boolean;
}

export interface Bridge {
  search(query: string, categoryIds?: string[], limit?: number): Promise<ProductSummary[]>;
  product(id: number): Promise<ProductDetail>;
  history(id: number, range?: HistoryRange): Promise<HistoryPoint[]>;
  events(): Promise<SaleEvent[]>;
  listBuilds(): Promise<Build[]>;
  saveBuild(build: Build): Promise<void>;
  deleteBuild(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
  openExternal(url: string): Promise<void>;
}

export const isTauri = () => typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

async function tauriBridge(): Promise<Bridge> {
  const { invoke } = await import("@tauri-apps/api/core");
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  return {
    search: (query, categoryIds, limit) => invoke("pricing_search", { query, categoryIds, limit }),
    product: (id) => invoke("pricing_product", { id }),
    history: (id, range = "OneYear") => invoke("pricing_history", { id, range }),
    events: () => invoke("pricing_events"),
    listBuilds: () => invoke("builds_list"),
    saveBuild: (build) => invoke("build_save", { build }),
    deleteBuild: (id) => invoke("build_delete", { id }),
    getSettings: () => invoke("settings_get"),
    saveSettings: (settings) => invoke("settings_save", { settings }),
    openExternal: (url) => openUrl(url),
  };
}

let instance: Promise<Bridge> | null = null;

/** Lazily resolves the native bridge, or the browser dev bridge outside Tauri. */
export function getBridge(): Promise<Bridge> {
  if (!instance) {
    instance = isTauri() ? tauriBridge() : import("./devBridge").then((m) => m.devBridge);
  }
  return instance;
}

/** Override the bridge (tests). */
export function setBridge(b: Bridge) {
  instance = Promise.resolve(b);
}

// Product details are requested from many places (picker fit checks, assistant, cards):
// de-duplicate in-flight and recent requests.
const productCache = new Map<number, Promise<ProductDetail>>();
export function getProduct(id: number): Promise<ProductDetail> {
  let p = productCache.get(id);
  if (!p) {
    p = getBridge().then((b) => b.product(id));
    p.catch(() => productCache.delete(id));
    productCache.set(id, p);
  }
  return p;
}

let eventsCache: Promise<SaleEvent[]> | null = null;
export function getEvents(): Promise<SaleEvent[]> {
  if (!eventsCache) {
    eventsCache = getBridge().then((b) => b.events());
    eventsCache.catch(() => (eventsCache = null));
  }
  return eventsCache;
}
