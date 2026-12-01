import { describe, expect, it } from "vitest";
import { newBuild } from "../buildOps";
import { applyStep, guidePrompt, guideIsStale, initialScene, partsFingerprint, sceneAt, uncoveredParts } from "../guide";
import { buildRig, resolveLayout, rigReport } from "../rig";
import type { Build, GuideStep } from "../types";
import { part } from "./helpers";

function gaming(): Build {
  const b = newBuild({ name: "Test", kind: "gaming", useCase: "", budget: { target: 20000, flexibility: "flexible" } });
  b.parts = [part("cpu", "cpu"), part("motherboard", "motherboard"), part("memory", "memory"), part("gpu", "gpu"), part("case", "case"), part("cooler", "cooler"), part("psu", "psu"), part("storage", "ssd")];
  return b;
}

const step = (action: GuideStep["action"], target?: GuideStep["target"]): GuideStep => ({ id: action, title: action, action, target, body: ["x"] });
const setup = { mode: "new" as const, os: "Windows 11", experience: "some" as const, extras: [], notes: "" };

describe("rig", () => {
  it("lays out every part with real proportions", () => {
    const b = gaming();
    const rig = buildRig(b);
    const kinds = rig.items.map((i) => i.kind);
    expect(kinds).toEqual(expect.arrayContaining(["case", "panel", "board", "cpu", "ram", "gpu", "cooler", "psu", "m2"]));
    expect(rig.items.filter((i) => i.kind === "ram")).toHaveLength(2);
    const gpu = rig.items.find((i) => i.kind === "gpu")!;
    expect(gpu.size[0]).toBe(b.parts.find((p) => p.slot === "gpu")!.specs.lengthMm ?? 300);
    // The case fits the board and the card.
    expect(rig.case.d).toBeGreaterThan(gpu.size[0]);
    expect(rig.case.h).toBeGreaterThan(rig.board.h + 100);
  });

  it("uses an ITX layout and a small case for ITX boards", () => {
    const b = gaming();
    b.parts = b.parts.map((p) => (p.slot === "motherboard" ? part("motherboard", "motherboard_itx") : p));
    expect(buildRig(b).board.ff).toBe("ITX");
  });

  it("splits an AIO into a pump on the CPU and a radiator in the case", () => {
    const b = gaming();
    b.parts = b.parts.map((p) => (p.slot === "cooler" ? part("cooler", "aio") : p));
    const rig = buildRig(b);
    expect(rig.items.find((i) => i.kind === "pump")?.parent).toBe("board");
    expect(rig.items.find((i) => i.kind === "radiator")?.parent).toBe("case");
  });

  it("reports dimensions, clearances and assumptions for the assistant", () => {
    const r = rigReport(gaming());
    expect(r).toMatch(/case: \d+ mm wide × \d+ mm tall × \d+ mm deep/);
    expect(r).toMatch(/case layout: .*ASSUMED/);
    expect(r).toMatch(/set_case_layout/);
    expect(r).toMatch(/graphics card: \d+ mm long/);
    expect(r).toMatch(/looks set: 0 of 8/);
  });

  it("applies the assistant's look over name-based defaults", () => {
    const b = gaming();
    b.parts[3] = { ...b.parts[3], look: { color: "#ffffff", rgb: null, fans: 2 } };
    const gpu = buildRig(b).items.find((i) => i.kind === "gpu")!;
    expect(gpu.look.color).toBe("#ffffff");
    expect(gpu.look.rgb).toBeNull();
    expect(gpu.look.fans).toBe(2);
  });
});

describe("case layouts", () => {
  const withLayout = (layout: NonNullable<Build["parts"][number]["layout"]>, specs: Partial<Build["parts"][number]["specs"]> = {}) => {
    const b = gaming();
    b.parts = b.parts.map((p) => (p.slot === "case" ? { ...p, layout, specs: { ...p.specs, ...specs } } : p));
    return b;
  };

  it("builds a wide box with a side chamber for the PSU and hot-swap drives", () => {
    const b = withLayout({ board: "vertical", psu: "side_chamber", drives: { bays35: 8, place: "side_chamber", hotswap: true } });
    b.parts.push({ ...part("storage", "hdd", 4), uid: "hdds" });
    const rig = buildRig(b);
    const tower = buildRig(gaming());
    expect(rig.case.mainD).toBeLessThan(rig.case.d);
    expect(rig.case.d).toBeGreaterThan(tower.case.d);
    expect(rig.case.h).toBeLessThan(tower.case.h); // no bottom PSU zone: a squarer box
    expect(rig.case.shroud).toBe(0);
    expect(rig.case.cages[0]?.bays).toBe(8);
    expect(rig.case.cages[0]?.backX).toBeDefined();
    const psu = rig.items.find((i) => i.kind === "psu")!;
    expect(psu.mount.pos[0]).toBeGreaterThanOrEqual(rig.case.mainD);
    const hdds = rig.items.filter((i) => i.kind === "hdd");
    expect(hdds).toHaveLength(4);
    expect(new Set(hdds.map((h) => h.mount.pos[1])).size).toBe(4); // stacked in separate bays
    for (const h of hdds) expect(h.mount.pos[0]).toBeGreaterThanOrEqual(rig.case.mainD);
    expect(rigReport(b)).toMatch(/PSU in its own chamber beside the motherboard/);
  });

  it("lays the motherboard flat in desktop cases and opens them from the top", () => {
    const rig = buildRig(withLayout({ board: "horizontal", psu: "side_chamber" }));
    expect(rig.boardMount.rot?.[0]).toBeCloseTo(-Math.PI / 2);
    expect(rig.case.layout.access).toBe("top");
    expect(rig.items.find((i) => i.key === "panel")!.mount.pos[1]).toBe(rig.case.h);
    // Tall enough for the cooler standing up from the board.
    const cooler = rig.items.find((i) => i.kind === "cooler")!;
    expect(rig.case.h).toBeGreaterThan(rig.boardMount.pos[1] + cooler.size[2]);
  });

  it("puts the PSU behind the tray in dual-chamber cases", () => {
    const rig = buildRig(withLayout({ board: "vertical", psu: "rear_chamber" }));
    expect(rig.case.trayZ).toBeGreaterThan(80);
    expect(rig.boardMount.pos[2]).toBeGreaterThan(rig.case.trayZ);
    const psu = rig.items.find((i) => i.kind === "psu")!;
    expect(psu.mount.pos[2] + psu.size[1]).toBeLessThanOrEqual(rig.case.trayZ);
  });

  it("mounts the graphics card in the case for vertical mounts", () => {
    const rig = buildRig(withLayout({ board: "vertical", psu: "bottom", gpu: "vertical" }));
    const gpu = rig.items.find((i) => i.kind === "gpu")!;
    expect(gpu.parent).toBe("case");
    expect(gpu.mount.basis).toBeTruthy();
  });

  it("uses real outer dimensions when given and fits the chambers inside", () => {
    const rig = buildRig(withLayout({ board: "vertical", psu: "side_chamber" }, { caseWidthMm: 300, caseHeightMm: 330, caseDepthMm: 420 }));
    expect([rig.case.w, rig.case.h, rig.case.d]).toEqual([300, 330, 420]);
    expect(rig.case.mainD).toBeLessThan(420);
    expect(rig.case.mainD).toBeGreaterThanOrEqual(rig.board.w + 20);
  });

  it("puts many drives on a low deck under a lying board, with a standing PSU when space is tight", () => {
    const b = withLayout({ board: "horizontal", psu: "front", drives: { bays35: 12, place: "bottom", hotswap: true }, access: "top" }, { caseWidthMm: 355, caseHeightMm: 350, caseDepthMm: 403 });
    b.parts.push({ ...part("storage", "hdd", 4), uid: "hdds" });
    const rig = buildRig(b);
    const deckTop = Math.max(...rig.case.cages.map((c) => c.pos[1] + c.size[1]));
    expect(deckTop).toBeLessThan(rig.case.h / 2); // stacked columns keep the deck low
    expect(rig.case.floor).toBeGreaterThanOrEqual(deckTop - 30);
    expect(rig.boardMount.pos[1]).toBeGreaterThan(deckTop - 30);
    for (const hd of rig.items.filter((i) => i.kind === "hdd")) {
      expect(hd.mount.pos[2] + 101).toBeLessThanOrEqual(rig.case.w);
      expect(hd.mount.pos[1]).toBeLessThan(deckTop);
    }
    const psu = rig.items.find((i) => i.kind === "psu")!;
    expect(psu.mount.rot?.[2]).toBeCloseTo(Math.PI / 2); // on end beside the board
    expect(psu.mount.pos[1] + 160).toBeLessThanOrEqual(rig.case.h);
  });

  it("still guesses desktop and NAS designs from the listing", () => {
    const b = gaming();
    b.parts = b.parts.map((p) => (p.slot === "case" ? { ...p, name: "Some NAS Case 8-bay" } : p));
    expect(resolveLayout(b)).toMatchObject({ psu: "side_chamber", assumed: true });
  });
});

describe("scene", () => {
  it("starts with everything boxed for a new build and ends fully running", () => {
    const b = gaming();
    const rig = buildRig(b);
    const s0 = initialScene(rig, "new");
    expect(Object.values(s0.stages).every((s) => s === "box")).toBe(true);
    const steps = [step("unbox"), step("install_cpu"), step("install_memory"), step("install_m2"), step("install_cooler"), step("prep_case"), step("install_psu"), step("install_motherboard"), step("install_gpu"), step("connect_cables"), step("close_case"), step("power_on"), step("bios"), step("install_os"), step("finish")];
    const end = sceneAt(b, { steps, setup }, steps.length - 1, rig);
    for (const it of rig.items) expect(end.stages[it.partUid]).toBe("mounted");
    expect(end.powered).toBe(true);
    expect(end.screen).toBe("desktop");
    expect(end.panelOn).toBe(true);
  });

  it("keeps the motherboard on the mat while parts go on it, then moves it into the opened case", () => {
    const b = gaming();
    const rig = buildRig(b);
    let s = initialScene(rig, "new");
    s = applyStep(s, step("install_cpu"), rig);
    const board = rig.items.find((i) => i.key === "board")!;
    expect(s.stages[board.partUid]).toBe("table");
    expect(s.focus.kind).toBe("board");
    s = applyStep(s, step("install_motherboard"), rig);
    expect(s.stages[board.partUid]).toBe("mounted");
    expect(s.panelOn).toBe(false);
  });

  it("is lenient about step order", () => {
    const b = gaming();
    const rig = buildRig(b);
    // GPU before anything else still produces a case that's out and open.
    const s = applyStep(initialScene(rig, "new"), step("install_psu"), rig);
    expect(s.stages[rig.items.find((i) => i.key === "case")!.partUid]).toBe("mounted");
    expect(s.panelOn).toBe(false);
  });

  it("upgrades start inside a running computer and swap the old part out", () => {
    const b = gaming();
    b.parts = b.parts.map((p) => (p.slot === "gpu" ? p : { ...p, owned: true }));
    const rig = buildRig(b, "upgrade");
    const ghost = rig.items.find((i) => i.ghost && i.slot === "gpu");
    expect(ghost).toBeTruthy();
    let s = initialScene(rig, "upgrade");
    expect(s.powered).toBe(true);
    expect(s.stages[ghost!.partUid]).toBe("mounted");
    s = applyStep(s, step("power_down"), rig);
    s = applyStep(s, step("open_case"), rig);
    s = applyStep(s, step("remove_part", "gpu"), rig);
    expect(s.stages[ghost!.partUid]).toBe("removed");
    s = applyStep(s, step("install_gpu"), rig);
    expect(s.stages[b.parts.find((p) => p.slot === "gpu")!.uid]).toBe("mounted");
  });

  it("names new parts no step installs", () => {
    const b = gaming();
    const missing = uncoveredParts(b, [step("unbox"), step("install_cpu")], "new");
    expect(missing.length).toBeGreaterThan(3);
    expect(missing).not.toContain(b.parts[0].name);
  });
});

describe("guide bookkeeping", () => {
  it("notices when parts change after the guide was written", () => {
    const b = gaming();
    b.guide = { createdAt: "", setup, title: "t", summary: "", totalMinutes: 60, tools: [], steps: [step("unbox")], fingerprint: partsFingerprint(b), progress: { step: 0, done: [], checks: [] } };
    expect(guideIsStale(b)).toBe(false);
    b.parts = b.parts.slice(1);
    expect(guideIsStale(b)).toBe(true);
  });

  it("asks for the 3D check, looks and the guide in one go", () => {
    const p = guidePrompt({ ...setup, mode: "upgrade", os: "keep", extras: ["Update the BIOS"], notes: "small desk" });
    expect(p).toMatch(/inspect_3d_model/);
    expect(p).toMatch(/set_part_look/);
    expect(p).toMatch(/write_build_guide/);
    expect(p).toMatch(/upgrade/);
    expect(p).toMatch(/small desk/);
  });
});

describe("persistence", () => {
  it("keeps the guide, progress and setup when a saved build is loaded", async () => {
    const { migrate } = await import("@/state/builds");
    const b = gaming();
    b.guideSetup = setup;
    b.guide = { createdAt: "x", setup, title: "t", summary: "", totalMinutes: 60, tools: ["Screwdriver"], steps: [step("unbox"), step("install_cpu")], fingerprint: "f", progress: { step: 1, done: ["unbox"], checks: ["install_cpu:0"] } };
    const loaded = migrate(JSON.parse(JSON.stringify(b)));
    expect(loaded.guide?.steps).toHaveLength(2);
    expect(loaded.guide?.progress).toEqual({ step: 1, done: ["unbox"], checks: ["install_cpu:0"] });
    expect(loaded.guide?.tools).toEqual(["Screwdriver"]);
    expect(loaded.guideSetup?.os).toBe("Windows 11");
  });

  it("drops a broken guide instead of crashing", async () => {
    const { migrate } = await import("@/state/builds");
    const b = { ...gaming(), guide: { steps: [{ nope: 1 }] } } as unknown as Build;
    expect(migrate(b).guide).toBeUndefined();
  });
});
