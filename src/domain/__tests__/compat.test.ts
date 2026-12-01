import { describe, expect, it } from "vitest";
import { checkBuild, checkCandidate } from "../compat";
import type { BuildKind, BuildPart, NormalizedSpecs, Slot } from "../types";
import { part } from "./helpers";

const custom = (slot: Slot, specs: NormalizedSpecs, quantity = 1, name = `custom ${slot}`): BuildPart => ({
  uid: `${slot}-${name}`,
  slot,
  productId: 9,
  name,
  image: null,
  price: 100,
  shopCount: 1,
  specs,
  quantity,
  addedBy: "user",
  addedAt: "2026-12-01T00:00:00Z",
});

const full = (): BuildPart[] => [
  part("cpu", "cpu"),
  part("motherboard", "motherboard"),
  part("memory", "memory"),
  part("gpu", "gpu"),
  part("storage", "ssd"),
  part("cooler", "aio"),
  part("case", "case"),
  part("psu", "psu"),
];

const run = (parts: BuildPart[], kind: BuildKind = "gaming") => checkBuild({ parts, kind });
const titles = (parts: BuildPart[], kind: BuildKind = "gaming") => run(parts, kind).issues.map((i) => i.title);
const errors = (parts: BuildPart[], kind: BuildKind = "gaming") =>
  run(parts, kind).issues.filter((i) => i.severity === "error").map((i) => i.title);

describe("checkBuild", () => {
  it("a sensible full build has no errors and status ok", () => {
    const report = run(full());
    expect(errors(full())).toEqual([]);
    expect(report.status).toBe("ok");
    expect(report.psuW).toBe(850);
  });

  it("socket mismatch", () => {
    const parts = full().map((p) => (p.slot === "motherboard" ? custom("motherboard", { ...p.specs, socket: "LGA1700" }) : p));
    expect(errors(parts)).toContain("Socket mismatch");
  });

  it("memory type mismatch with board", () => {
    const parts = full().map((p) => (p.slot === "memory" ? part("memory", "memory_ddr4") : p));
    expect(errors(parts)).toContain("Memory type mismatch");
  });

  it("too many memory modules for the board", () => {
    const parts = full().map((p) => (p.slot === "memory" ? part("memory", "memory", 3) : p)); // 3 kits × 2 = 6 sticks
    expect(errors(parts)).toContain("Not enough memory slots");
  });

  it("GPU too long for the case", () => {
    const parts = full().map((p) => (p.slot === "gpu" ? custom("gpu", { lengthMm: 400, tdpW: 300 }) : p));
    expect(errors(parts)).toContain("Graphics card too long");
  });

  it("unknown GPU length is unverified, not an error", () => {
    const parts = full().map((p) => (p.slot === "gpu" ? custom("gpu", { tdpW: 250 }) : p));
    const report = run(parts);
    expect(report.issues.some((i) => i.severity === "error")).toBe(false);
    expect(report.issues.find((i) => i.id === "gpu-length-unknown")?.severity).toBe("info");
  });

  it("PSU sizing bands", () => {
    const tight = full().map((p) => (p.slot === "psu" ? custom("psu", { wattage: 600 }) : p));
    expect(run(tight).issues.find((i) => i.id === "psu-headroom")?.severity).toBe("warning");
    const under = full().map((p) => (p.slot === "psu" ? custom("psu", { wattage: 450 }) : p));
    expect(errors(under)).toContain("Power supply too weak");
  });

  it("no display output", () => {
    const noGpu = full()
      .filter((p) => p.slot !== "gpu")
      .map((p) => (p.slot === "cpu" ? custom("cpu", { ...p.specs, igpu: false }) : p));
    // Gaming needs a GPU anyway: reported as incomplete, not as a display conflict.
    expect(errors(noGpu)).not.toContain("No display output");
    expect(run(noGpu).issues.find((i) => i.id === "missing")?.detail).toMatch(/Graphics card/);
    expect(errors(noGpu, "office")).toContain("No display output");
    // A server can run headless: downgrade to a warning.
    expect(errors(noGpu, "server")).not.toContain("No display output");
    expect(titles(noGpu, "server")).toContain("No display output");
  });

  it("board too big for the case", () => {
    const parts = full().map((p) => (p.slot === "case" ? custom("case", { supportedFormFactors: ["ITX"], maxGpuLengthMm: 330 }) : p));
    expect(errors(parts)).toContain("Motherboard doesn't fit the case");
  });

  it("cooler socket support uses mounting compatibility", () => {
    const amd = full().map((p) => (p.slot === "cooler" ? custom("cooler", { coolerType: "air", coolerSockets: ["LGA1700"], heightMm: 150 }) : p));
    expect(errors(amd)).toContain("Cooler doesn't fit the CPU socket");
    const am4Mount = full().map((p) => (p.slot === "cooler" ? custom("cooler", { coolerType: "air", coolerSockets: ["AM4"], heightMm: 150 }) : p));
    expect(errors(am4Mount)).not.toContain("Cooler doesn't fit the CPU socket");
  });

  it("air cooler taller than case clearance", () => {
    const parts = full().map((p) => (p.slot === "cooler" ? custom("cooler", { coolerType: "air", coolerSockets: ["AM5"], heightMm: 175 }) : p));
    expect(errors(parts)).toContain("CPU cooler too tall");
  });

  it("more M.2 drives than slots", () => {
    const parts = [...full().filter((p) => p.slot !== "storage"), part("storage", "ssd", 3)];
    expect(errors(parts)).toContain("Not enough M.2 slots");
  });

  it("an imported computer isn't 'incomplete' just because some parts couldn't be detected", () => {
    const parts = full()
      .filter((p) => !["psu", "case", "cooler"].includes(p.slot))
      .map((p) => ({ ...p, owned: true }));
    const report = run(parts);
    expect(report.status).not.toBe("incomplete");
    expect(report.issues.find((i) => i.id === "missing")).toMatchObject({ severity: "info", title: "Not everything listed" });
  });

  it("missing essentials make the build incomplete", () => {
    const report = run([part("cpu", "cpu")]);
    expect(report.status).toBe("incomplete");
    expect(report.issues.find((i) => i.id === "missing")?.detail).toMatch(/Motherboard/);
  });

  it("missing fit-critical data is reported as unverified instead of silently passing", () => {
    const parts = full().map((p) =>
      p.slot === "motherboard" ? custom("motherboard", { socket: "AM5" }) : p.slot === "psu" ? custom("psu", {}) : p,
    );
    const ids = run(parts).issues.filter((i) => i.severity === "info").map((i) => i.id);
    expect(ids).toEqual(expect.arrayContaining(["formfactor-unknown", "memtype-unknown", "psu-unknown"]));
  });

  it("an estimate built on guessed wattage never raises a hard power error", () => {
    // GPU and CPU with no power data: the draw is guessed, so at most a warning.
    const parts = full().map((p) =>
      p.slot === "gpu" ? custom("gpu", { lengthMm: 300 }) : p.slot === "cpu" ? custom("cpu", { socket: "AM5", memoryTypes: ["DDR5"], igpu: true }) : p.slot === "psu" ? custom("psu", { wattage: 300 }) : p,
    );
    const psu = run(parts).issues.find((i) => i.id === "psu-headroom");
    expect(psu?.severity).toBe("warning");
  });

  it("missing data never produces errors", () => {
    const parts: BuildPart[] = (["cpu", "motherboard", "memory", "gpu", "storage", "cooler", "case", "psu"] as Slot[]).map((s) => custom(s, {}));
    expect(errors(parts)).toEqual([]);
  });
});

describe("checkCandidate", () => {
  it("reports what a candidate would break", () => {
    const build = { parts: full().filter((p) => p.slot !== "motherboard"), kind: "gaming" as BuildKind };
    const issues = checkCandidate(build, "motherboard", { socket: "LGA1851", memoryType: "DDR5", formFactor: "ATX" }, "Intel board");
    expect(issues.map((i) => i.title)).toContain("Socket mismatch");
  });

  it("doesn't flag a CPU without iGPU while the build's GPU is still to be chosen", () => {
    const build = { parts: [part("motherboard", "motherboard")], kind: "gaming" as BuildKind };
    const issues = checkCandidate(build, "cpu", { socket: "AM5", igpu: false, memoryTypes: ["DDR5"] }, "Ryzen 7 9700X");
    expect(issues).toEqual([]);
    // An office build doesn't need a GPU, so the warning is real there.
    const office = checkCandidate({ ...build, kind: "office" }, "cpu", { socket: "AM5", igpu: false }, "Ryzen 7 9700X");
    expect(office.map((i) => i.title)).toContain("No display output");
  });

  it("ignores issues unrelated to the candidate", () => {
    const build = { parts: full().filter((p) => p.slot !== "gpu").map((p) => (p.slot === "psu" ? custom("psu", { wattage: 300 }) : p)), kind: "gaming" as BuildKind };
    const issues = checkCandidate(build, "memory", { memoryType: "DDR5", modules: 2, capacityGB: 32 }, "ram");
    expect(issues).toEqual([]);
  });
});
