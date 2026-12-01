import { describe, expect, it } from "vitest";
import { newBuild } from "@/domain/buildOps";
import { part } from "@/domain/__tests__/helpers";
import { partsListMarkdown } from "../exportList";

describe("partsListMarkdown", () => {
  it("lists parts with prices, marks owned ones and totals only new parts", () => {
    const b = { ...newBuild({ name: "Main rig", kind: "gaming", useCase: "", budget: { target: 0, flexibility: "open" } }) };
    b.parts = [{ ...part("cpu", "cpu"), owned: true }, { ...part("gpu", "gpu"), bestShop: "Komplett" }, part("memory", "memory", 2)];
    const md = partsListMarkdown(b);
    expect(md.split("\n")[0]).toBe("**Main rig**");
    expect(md).toMatch(/- Processor: AMD Ryzen 7 9800X3D.* — already owned/);
    expect(md).toMatch(/- Graphics card: .* — 1 000 kr \(Komplett\)/);
    expect(md).toMatch(/- Memory: 2× .* — 2 000 kr/);
    expect(md).toMatch(/New parts: 3 000 kr/);
  });
});
