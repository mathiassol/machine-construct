import { describe, expect, it } from "vitest";
import { addPart, newBuild, removePart, setQuantity, buildTotal } from "../buildOps";
import { part } from "./helpers";

describe("build operations", () => {
  it("creates a build from a draft with sensible defaults", () => {
    const b = newBuild({ name: "Gaming rig", kind: "gaming", useCase: "1440p", budget: { target: 20000, flexibility: "flexible" } });
    expect(b.id).toMatch(/^[A-Za-z0-9_-]{6,}$/);
    expect(b.parts).toEqual([]);
    expect(b.conversation).toEqual({ api: [], display: [] });
    expect(b.schemaVersion).toBe(1);
  });

  it("adds parts, replacing single-slot parts and stacking multi-slot ones", () => {
    let b = newBuild({ name: "x", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    b = addPart(b, part("cpu", "cpu"));
    b = addPart(b, { ...part("cpu", "cpu_intel"), uid: "other" });
    expect(b.parts.filter((p) => p.slot === "cpu")).toHaveLength(1);
    expect(b.parts[0].uid).toBe("other");
    b = addPart(b, part("storage", "ssd"));
    b = addPart(b, part("storage", "hdd"));
    expect(b.parts.filter((p) => p.slot === "storage")).toHaveLength(2);
    expect(buildTotal(b)).toBe(3000);
  });

  it("adding the same product to a multi slot increases quantity", () => {
    let b = newBuild({ name: "x", kind: "nas", useCase: "", budget: { target: 1, flexibility: "open" } });
    b = addPart(b, part("storage", "hdd"));
    b = addPart(b, { ...part("storage", "hdd"), uid: "dup" });
    expect(b.parts).toHaveLength(1);
    expect(b.parts[0].quantity).toBe(2);
  });

  it("removes and re-quantifies", () => {
    let b = newBuild({ name: "x", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    b = addPart(b, part("memory", "memory"));
    b = setQuantity(b, "memory-memory", 2);
    expect(buildTotal(b)).toBe(2000);
    b = setQuantity(b, "memory-memory", 0);
    expect(b.parts).toHaveLength(0);
    b = addPart(b, part("gpu", "gpu"));
    b = removePart(b, "gpu-gpu");
    expect(b.parts).toHaveLength(0);
  });
});
