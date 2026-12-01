import { describe, expect, it } from "vitest";
import fixture from "@/domain/__tests__/products.fixture.json";
import { setBridge, type Bridge } from "@/lib/bridge";
import { useBuilds } from "../builds";
import { useUI } from "../ui";

describe("picker", () => {
  it("resolves a fit status for every result, not just the first dozen", async () => {
    const items = Array.from({ length: 24 }, (_, i) => ({ id: 500 + i, name: `CPU ${i}`, categoryId: "500", categoryPath: [], price: 1000 + i, shopCount: 2, image: null }));
    setBridge({
      search: async () => items,
      product: async (id: number) => ({ summary: { ...items.find((x) => x.id === id)! }, properties: fixture.cpu.properties as never, offers: [] }),
      saveBuild: async () => {},
    } as unknown as Bridge);
    useBuilds.setState({ builds: {}, order: [], activeId: null, loaded: true });
    useBuilds.getState().create({ name: "T", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    await useUI.getState().openPicker("cpu", { query: "ryzen" });
    for (let i = 0; i < 50 && useUI.getState().picker.results.some((r) => r.fit === "pending"); i++) await new Promise((r) => setTimeout(r, 10));
    const results = useUI.getState().picker.results;
    expect(results).toHaveLength(24);
    expect(results.filter((r) => r.fit === "pending")).toHaveLength(0);
  });
});
