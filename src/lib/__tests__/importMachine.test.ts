import { describe, expect, it } from "vitest";
import raw from "@/domain/__tests__/fixtures/hw-windows.json";
import { planImport, type RawHardware } from "@/domain/hardware";
import { setBridge, type Bridge } from "../bridge";
import { matchItems, toParts } from "../importMachine";

const catalog = [
  { id: 11, name: "AMD Ryzen 9 9950X3D 4.3GHz Socket AM5 Box", categoryId: "500" },
  { id: 12, name: "AMD Ryzen 9 9950X 4.3GHz Socket AM5 Box", categoryId: "500" },
  { id: 21, name: "Gigabyte X870 AORUS ELITE WIFI7", categoryId: "1320" },
  { id: 31, name: "Corsair Vengeance DDR5 6000MHz 32GB (CMK32GX5M2D6000Z38)", categoryId: "2256" },
  { id: 41, name: "Kingston A2000 M.2 NVMe 1TB (SA2000M8/1000G)", categoryId: "893" },
];

function install() {
  const searches: string[] = [];
  setBridge({
    search: async (q: string, cats: string[] = []) => {
      searches.push(q);
      return catalog
        .filter((c) => !cats.length || cats.includes(c.categoryId))
        .filter((c) => q.toLowerCase().split(/\s+/).some((w) => c.name.toLowerCase().includes(w.slice(0, 6).toLowerCase())))
        .map((c) => ({ ...c, categoryPath: [], price: 1000 + c.id, shopCount: 3, image: null }));
    },
    product: async (id: number) => {
      const c = catalog.find((x) => x.id === id)!;
      return { summary: { ...c, categoryPath: [], price: 1000 + id, shopCount: 3, image: null }, properties: [], offers: [{ shop: "S", price: 1000 + id, priceExclShipping: null, stock: "in_stock", url: null }] };
    },
  } as unknown as Bridge);
  return searches;
}

describe("matchItems", () => {
  it("matches each detected component, preferring the exact model", async () => {
    install();
    const plan = planImport(raw as RawHardware);
    const matches = await matchItems(plan.items);
    const by = (slot: string) => matches.find((m) => m.item.slot === slot)!;
    expect(by("cpu").product?.id).toBe(12);
    expect(by("cpu").confidence).toBe("matched");
    expect(by("motherboard").product?.id).toBe(21);
    expect(by("memory").product?.id).toBe(31);
    expect(by("storage").product?.id).toBe(41);
    expect(by("gpu").confidence).toBe("none"); // not in this tiny catalog
  });
});

describe("toParts", () => {
  it("creates owned parts: catalog products for matches, named parts with detected specs otherwise", async () => {
    install();
    const plan = planImport(raw as RawHardware);
    const parts = await toParts(await matchItems(plan.items));
    expect(parts.every((p) => p.owned)).toBe(true);
    const cpu = parts.find((p) => p.slot === "cpu")!;
    expect(cpu.productId).toBe(12);
    expect(cpu.specs.cores).toBe(16); // detected specs fill gaps the catalog lacks
    const gpu = parts.find((p) => p.slot === "gpu")!;
    expect(gpu.productId).toBe(0);
    expect(gpu.name).toBe("Asus GeForce RTX 3070 Ti");
    expect(gpu.price).toBeNull();
    expect(gpu.specs.tdpW).toBe(220);
  });
});
