import { beforeEach, describe, expect, it, vi } from "vitest";
import { setBridge, type Bridge } from "@/lib/bridge";
import { useBuilds } from "../builds";
import { part } from "@/domain/__tests__/helpers";
import type { Build } from "@/domain/types";

function fakeBridge(initial: Build[] = []) {
  const saved = new Map<string, Build>(initial.map((b) => [b.id, b]));
  const b: Partial<Bridge> = {
    listBuilds: async () => [...saved.values()],
    saveBuild: vi.fn(async (build: Build) => void saved.set(build.id, build)),
    deleteBuild: vi.fn(async (id: string) => void saved.delete(id)),
  };
  setBridge(b as Bridge);
  return { saved, bridge: b };
}

describe("builds store", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    useBuilds.setState({ builds: {}, order: [], activeId: null, loaded: false });
  });

  it("creates, adds parts, totals and persists (debounced)", async () => {
    const { saved } = fakeBridge();
    const id = useBuilds.getState().create({ name: "Rig", kind: "gaming", useCase: "", budget: { target: 20000, flexibility: "flexible" } });
    expect(useBuilds.getState().activeId).toBe(id);
    useBuilds.getState().addPart(id, part("cpu", "cpu"));
    useBuilds.getState().addPart(id, part("gpu", "gpu"));
    expect(useBuilds.getState().builds[id].parts).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(600);
    expect(saved.get(id)?.parts).toHaveLength(2);
  });

  it("removes parts and edits targets through update()", () => {
    fakeBridge();
    const id = useBuilds.getState().create({ name: "Rig", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    useBuilds.getState().addPart(id, part("cpu", "cpu"));
    useBuilds.getState().removePart(id, "cpu-cpu");
    useBuilds.getState().update(id, (b) => {
      b.targets.push({ id: "t1", text: "32 GB DDR5", priority: "must", source: "user" });
    });
    const b = useBuilds.getState().builds[id];
    expect(b.parts).toHaveLength(0);
    expect(b.targets[0].text).toBe("32 GB DDR5");
  });

  it("loads saved builds sorted by most recently updated", async () => {
    const mk = (id: string, updatedAt: string) => ({ id, updatedAt, name: id, parts: [], schemaVersion: 1 }) as unknown as Build;
    fakeBridge([mk("old", "2026-01-01T00:00:00Z"), mk("new", "2026-06-01T00:00:00Z")]);
    await useBuilds.getState().load();
    expect(useBuilds.getState().order).toEqual(["new", "old"]);
    expect(useBuilds.getState().builds.new.visuals).toEqual([]); // migrated defaults
  });
});
