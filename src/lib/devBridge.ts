// Browser-only bridge used by `vite dev` outside Tauri so the UI can be iterated on in a
// regular browser. Price calls go through the Vite dev proxy (/__pj); storage uses localStorage.
import type { Build, HistoryPoint, ProductDetail, ProductSummary, Property, SaleEvent } from "@/domain/types";
import type { Bridge, Settings } from "./bridge";

const SEARCH = "query($query:String!,$limit:Int){ newSearch(query:$query){ results { products(offset:0, limit:$limit){ nodes { ... on Product { id name category{ path{ id name } } priceSummary{ regular count } media{ first(width:_280) } } } } } } }";
const PRODUCT = "query($id:Int!){ product(id:$id){ id name category{ path{ id name } } priceSummary{ regular count } media{ first(width:_280) } properties{ nodes{ id type name unit ... on PropertyNumber{number} ... on PropertyString{value} ... on PropertyList{values} ... on PropertyBoolean{boolean} } } prices{ nodes{ externalUri price{ inclShipping exclShipping } stock{ status } store{ name } } } } }";
const HISTORY = "query($id:Int!,$timeRange:TimeRange!){ product(id:$id){ historyV2(timeRange:$timeRange){ historyItems{ date price shopName } } } }";
const EVENTS = "{ importantDates{ startDate endDate name } }";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type J = any;

async function gql(query: string, variables: Record<string, unknown>): Promise<J> {
  const r = await fetch("/__pj", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ query, variables }) });
  if (!r.ok) throw new Error(`price service error: HTTP ${r.status}`);
  const j = await r.json();
  if (j.errors && !j.data) throw new Error(j.errors.map((e: J) => e.message).join("; "));
  return j.data;
}

const summary = (n: J): ProductSummary => {
  const path = n.category?.path ?? [];
  return {
    id: n.id,
    name: n.name,
    categoryId: path.at(-1)?.id ?? null,
    categoryPath: path.map((p: J) => p.name),
    price: n.priceSummary?.regular ?? null,
    shopCount: n.priceSummary?.count ?? 0,
    image: n.media?.first ?? null,
  };
};

const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
const KEY = "mc.dev.builds";
const readBuilds = (): Record<string, Build> => JSON.parse(localStorage.getItem(KEY) ?? "{}");

export const devBridge: Bridge = {
  async search(query, categoryIds = [], limit = 20) {
    const fetchN = categoryIds.length ? Math.min(60, limit * 3) : limit;
    const d = await gql(SEARCH, { query, limit: fetchN });
    const items: ProductSummary[] = (d.newSearch.results.products.nodes as J[]).filter((n) => n.id).map(summary);
    return items.filter((i) => !categoryIds.length || (i.categoryId && categoryIds.includes(i.categoryId))).slice(0, limit);
  },
  async product(id) {
    const d = await gql(PRODUCT, { id });
    if (!d.product) throw new Error("product not found");
    const properties: Property[] = (d.product.properties?.nodes ?? [])
      .map((n: J) => {
        const value = n.number ?? (typeof n.value === "string" ? n.value : n.values?.length ? n.values : typeof n.boolean === "boolean" ? n.boolean : null);
        return value === null ? null : { id: n.id, name: n.name, kind: n.type, unit: n.unit, value };
      })
      .filter(Boolean);
    const offers = (d.product.prices?.nodes ?? [])
      .map((o: J) => ({ shop: o.store?.name, price: o.price?.inclShipping, priceExclShipping: o.price?.exclShipping ?? null, stock: o.stock?.status ?? "unknown", url: o.externalUri ?? null }))
      .filter((o: J) => o.shop && o.price != null)
      .sort((a: J, b: J) => a.price - b.price);
    return { summary: summary(d.product), properties, offers } satisfies ProductDetail;
  },
  async history(id, range = "OneYear") {
    const d = await gql(HISTORY, { id, timeRange: range });
    return (d.product?.historyV2?.historyItems ?? []).map((h: J) => ({ date: h.date, price: h.price, shop: h.shopName ?? null })) as HistoryPoint[];
  },
  async events() {
    const d = await gql(EVENTS, {});
    return (d.importantDates as J[]).map((e) => ({ name: e.name, start: e.startDate, end: e.endDate })) as SaleEvent[];
  },
  async listBuilds() {
    await delay(50);
    return Object.values(readBuilds());
  },
  async saveBuild(build) {
    localStorage.setItem(KEY, JSON.stringify({ ...readBuilds(), [build.id]: build }));
  },
  async deleteBuild(id) {
    const all = readBuilds();
    delete all[id];
    localStorage.setItem(KEY, JSON.stringify(all));
  },
  async getSettings() {
    return JSON.parse(localStorage.getItem("mc.dev.settings") ?? "{}") as Settings;
  },
  async saveSettings(settings) {
    localStorage.setItem("mc.dev.settings", JSON.stringify(settings));
  },
  async openExternal(url) {
    window.open(url, "_blank", "noopener");
  },
};
