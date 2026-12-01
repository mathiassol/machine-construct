import Anthropic from "@anthropic-ai/sdk";
import { beforeEach, describe, expect, it } from "vitest";
import fixture from "@/domain/__tests__/products.fixture.json";
import type { Bridge } from "@/lib/bridge";
import { setBridge } from "@/lib/bridge";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";
import { executeTool } from "../executor";
import { runAgentTurn, type StreamingClient } from "../loop";
import { buildSnapshot } from "../snapshot";

const PRODUCTS: Record<number, keyof typeof fixture> = { 101: "cpu", 102: "gpu", 103: "motherboard" };

function installBridge() {
  const bridge: Partial<Bridge> = {
    product: async (id: number) => {
      const key = PRODUCTS[id];
      if (!key) throw new Error("product not found");
      const f = fixture[key];
      return {
        summary: { id, name: f.name, categoryId: null, categoryPath: [], price: 5000, shopCount: 3, image: null },
        properties: f.properties as never,
        offers: [{ shop: "Shop A", price: 4990, priceExclShipping: 4990, stock: "in_stock", url: "https://example.com/a" }],
      };
    },
    search: async () => [],
    saveBuild: async () => {},
    events: async () => [],
    history: async () => [],
  };
  setBridge(bridge as Bridge);
}

function freshBuild() {
  useBuilds.setState({ builds: {}, order: [], activeId: null, loaded: true });
  return useBuilds.getState().create({ name: "Test", kind: "gaming", useCase: "1440p gaming", budget: { target: 20000, flexibility: "flexible" } });
}

const ctx = (buildId: string) => ({ buildId, onActivity: () => {} });

describe("executeTool", () => {
  beforeEach(() => {
    installBridge();
  });

  it("write_build_guide saves a guide, opens it and flags parts no step installs", async () => {
    const id = freshBuild();
    await executeTool("add_part", { product_id: 101, slot: "cpu", reason: "x" }, ctx(id));
    await executeTool("add_part", { product_id: 102, slot: "gpu", reason: "x" }, ctx(id));
    useBuilds.getState().setActive(id);
    const r = await executeTool(
      "write_build_guide",
      { title: "Your build", summary: "s", total_minutes: 90, tools: ["Screwdriver"], steps: [{ title: "Unbox", action: "unbox", body: ["Open the boxes"] }, { title: "CPU", action: "install_cpu", body: ["Lift the lever"] }, { title: "Boot", action: "power_on", body: ["Press power"] }, { title: "Done", action: "bios", body: ["Check"] }] },
      ctx(id),
    );
    expect(r.isError).toBeFalsy();
    const g = useBuilds.getState().builds[id].guide!;
    expect(g.steps.map((s) => s.id)).toEqual(["s1", "s2", "s3", "s4"]);
    expect(useUI.getState().tab).toBe("guide");
    expect(r.content).toMatch(/no step installs/);
  });

  it("set_part_look styles parts and accepts 'none' for RGB", async () => {
    const id = freshBuild();
    await executeTool("add_part", { product_id: 102, slot: "gpu", reason: "x" }, ctx(id));
    const r = await executeTool("set_part_look", { looks: [{ slot: "gpu", color: "#ffffff", rgb: "none", fans: 3 }, { slot: "case", color: "#000000" }] }, ctx(id));
    const look = useBuilds.getState().builds[id].parts[0].look!;
    expect(look).toMatchObject({ color: "#ffffff", rgb: null, fans: 3 });
    expect(r.content).toMatch(/Not in the build: case/);
  });

  it("set_case_layout reshapes the case and the guide flags an unchecked one", async () => {
    const id = freshBuild();
    await executeTool("add_part", { product_id: 103, slot: "case", reason: "x" }, ctx(id));
    const guide = { title: "Guide", summary: "", total_minutes: 30, tools: [], steps: [{ title: "Unbox", action: "unbox", body: ["Open it"] }, { title: "Case", action: "prep_case", body: ["Open it"] }, { title: "Boot", action: "power_on", body: ["Press it"] }, { title: "Done", action: "finish", body: ["Check it"] }] };
    const before = await executeTool("write_build_guide", guide, ctx(id));
    expect(before.content).toMatch(/assumed standard layout/);
    const r = await executeTool("set_case_layout", { motherboard: "vertical", psu: "side_chamber", drive_bays_35: 6, hotswap: true, width_mm: 300, height_mm: 330, depth_mm: 420, note: "squat NAS box" }, ctx(id));
    expect(r.isError).toBeFalsy();
    expect(r.content).toMatch(/own chamber beside the motherboard/);
    const c = useBuilds.getState().builds[id].parts.find((p) => p.slot === "case")!;
    expect(c.layout).toMatchObject({ board: "vertical", psu: "side_chamber", drives: { bays35: 6, place: "side_chamber", hotswap: true } });
    expect(c.specs.caseHeightMm).toBe(330);
    const after = await executeTool("write_build_guide", guide, ctx(id));
    expect(after.content).not.toMatch(/assumed standard layout/);
  });

  it("rejects a guide step with an unknown scene action", async () => {
    const id = freshBuild();
    const r = await executeTool("write_build_guide", { title: "x", summary: "", total_minutes: 30, tools: [], steps: [{ title: "a", action: "dance", body: ["b"] }] }, ctx(id));
    expect(r.isError).toBe(true);
  });

  it("add_part with an unknown product is an error and leaves the build unchanged", async () => {
    const id = freshBuild();
    const r = await executeTool("add_part", { product_id: 999, slot: "cpu", reason: "x" }, ctx(id));
    expect(r.isError).toBe(true);
    expect(useBuilds.getState().builds[id].parts).toHaveLength(0);
  });

  it("add_part adds an assistant part with normalised specs and flashes it", async () => {
    const id = freshBuild();
    const r = await executeTool("add_part", { product_id: 101, slot: "cpu", reason: "Best gaming CPU" }, ctx(id));
    expect(r.isError).toBeFalsy();
    const p = useBuilds.getState().builds[id].parts[0];
    expect(p.addedBy).toBe("assistant");
    expect(p.specs.socket).toBe("AM5");
    expect(p.price).toBe(4990);
    expect(useUI.getState().highlights[p.uid]).toBeDefined();
    expect(r.content).toMatch(/total/i);
  });

  it("rejects invalid input", async () => {
    const id = freshBuild();
    const r = await executeTool("add_part", { product_id: "abc", slot: "cpu" }, ctx(id));
    expect(r.isError).toBe(true);
  });

  it("show_visual validates type and stores the visual", async () => {
    const id = freshBuild();
    expect((await executeTool("show_visual", { type: "hologram", title: "x", data: {} }, ctx(id))).isError).toBe(true);
    const ok = await executeTool(
      "show_visual",
      { type: "insight_cards", title: "Summary", data: { cards: [{ title: "Total", value: "19 990 kr" }] } },
      ctx(id),
    );
    expect(ok.isError).toBeFalsy();
    const b = useBuilds.getState().builds[id];
    expect(b.visuals).toHaveLength(1);
    expect(useUI.getState().overlayVisualId).toBe(b.visuals[0].id);
  });

  it("add_note and set_targets record assistant-authored guidance", async () => {
    const id = freshBuild();
    await executeTool("add_note", { text: "Prioritise random 4K latency over sequential speed", slot: "storage" }, ctx(id));
    await executeTool("set_targets", { targets: [{ text: "32 GB DDR5", slot: "memory", priority: "must" }] }, ctx(id));
    const b = useBuilds.getState().builds[id];
    expect(b.notes[0]).toMatchObject({ slot: "storage", source: "assistant" });
    expect(b.targets[0]).toMatchObject({ text: "32 GB DDR5", priority: "must", source: "assistant" });
  });

  it("unknown tool is an error", async () => {
    const id = freshBuild();
    expect((await executeTool("format_disk", {}, ctx(id))).isError).toBe(true);
  });
});

describe("upgrade builds", () => {
  beforeEach(() => installBridge());

  it("snapshot marks owned parts and an open budget", async () => {
    const id = freshBuild();
    useBuilds.getState().update(id, (d) => {
      d.budget = { target: 0, flexibility: "open" };
    });
    await executeTool("add_part", { product_id: 101, slot: "cpu", reason: "x" }, ctx(id));
    useBuilds.getState().update(id, (d) => void (d.parts[0].owned = true));
    const s = buildSnapshot(useBuilds.getState().builds[id], new Date("2026-12-01T10:00:00Z"));
    expect(s).toMatch(/budget: none set/);
    expect(s).toMatch(/upgrade build/i);
    expect(s).toMatch(/AMD Ryzen 7 9800X3D.*\(owned/);
  });

  it("add_parts commits several picks in one call and reports each", async () => {
    const id = freshBuild();
    const r = await executeTool(
      "add_parts",
      { parts: [{ product_id: 101, slot: "cpu", reason: "fast" }, { product_id: 103, slot: "motherboard", reason: "fits" }, { product_id: 999, slot: "gpu", reason: "?" }] },
      ctx(id),
    );
    const b = useBuilds.getState().builds[id];
    expect(b.parts.map((p) => p.slot).sort()).toEqual(["cpu", "motherboard"]);
    expect(r.isError).toBeFalsy();
    expect(r.content).toMatch(/999/); // the bad id is reported, the rest still added
  });

  it("validates the upgrade_plan visual", async () => {
    const id = freshBuild();
    const ok = await executeTool(
      "show_visual",
      { type: "upgrade_plan", title: "What to upgrade", data: { steps: [{ slot: "gpu", title: "Graphics card", product_id: 102, cost: 7990, impact: 5, note: "Biggest gain at 1440p" }] } },
      ctx(id),
    );
    expect(ok.isError).toBeFalsy();
    const bad = await executeTool("show_visual", { type: "upgrade_plan", title: "x", data: { steps: [{ slot: "gpu", impact: 9 }] } }, ctx(id));
    expect(bad.isError).toBe(true);
  });
});

describe("buildSnapshot", () => {
  it("summarises parts, budget and compatibility", async () => {
    installBridge();
    const id = freshBuild();
    await executeTool("add_part", { product_id: 101, slot: "cpu", reason: "x" }, ctx(id));
    const s = buildSnapshot(useBuilds.getState().builds[id], new Date("2026-12-01T10:00:00Z"));
    expect(s).toContain("<build_state>");
    expect(s).toContain("AMD Ryzen 7 9800X3D");
    expect(s).toContain("20 000 kr");
    expect(s).toMatch(/today: 2026-12-01/);
    expect(s).toMatch(/Still needed/);
    // Per-turn reply-style reminder sits right next to every request.
    expect(s).toMatch(/reply_style:.*3 short sentences.*never list/i);
  });
});

/** Fake streaming client returning scripted messages. */
function scripted(messages: Partial<Anthropic.Beta.BetaMessage>[], onRequest?: (p: unknown) => void): StreamingClient {
  let i = 0;
  return {
    beta: {
      messages: {
        stream(params: unknown) {
          onRequest?.(structuredClone(params));
          const msg = messages[i++];
          const listeners: Record<string, ((x: unknown) => void)[]> = {};
          return {
            on(ev: string, cb: (x: unknown) => void) {
              (listeners[ev] ??= []).push(cb);
              return this;
            },
            async finalMessage() {
              for (const b of msg.content ?? []) if (b.type === "text") listeners.text?.forEach((cb) => cb(b.text));
              return { usage: {}, stop_details: null, ...msg } as Anthropic.Beta.BetaMessage;
            },
          };
        },
      },
    },
  } as unknown as StreamingClient;
}

describe("runAgentTurn", () => {
  beforeEach(() => installBridge());

  it("runs tools and continues until the model ends its turn", async () => {
    const id = freshBuild();
    const requests: unknown[] = [];
    const client = scripted(
      [
        {
          stop_reason: "tool_use",
          content: [{ type: "tool_use", id: "tu1", name: "add_note", input: { text: "Quiet matters" } } as never],
        },
        { stop_reason: "end_turn", content: [{ type: "text", text: "Noted — I'll keep it quiet.", citations: null } as never] },
      ],
      (p) => requests.push(p),
    );
    const res = await runAgentTurn(id, "Make it quiet", { client, model: "claude-opus-5-5", effort: "medium" });
    expect(res.kind).toBe("ok");
    const b = useBuilds.getState().builds[id];
    expect(b.notes).toHaveLength(1);
    expect(b.conversation.api).toHaveLength(4);
    const visible = b.conversation.display.filter((m) => !m.hidden);
    expect(visible.map((m) => m.role)).toEqual(["user", "assistant"]);
    expect(visible[1].text).toContain("Noted");
    expect(visible[1].activity?.[0]).toMatchObject({ kind: "note", status: "done" });
    // The second request carries the tool result in a single user message.
    const second = requests[1] as { messages: { role: string; content: { type: string }[] }[] };
    expect(second.messages.at(-1)?.content[0].type).toBe("tool_result");
  });

  it("maps authentication failures to an auth result and keeps history valid", async () => {
    const id = freshBuild();
    const client = {
      beta: {
        messages: {
          stream() {
            throw new Anthropic.AuthenticationError(401, { type: "error" }, "invalid x-api-key", new Headers());
          },
        },
      },
    } as unknown as StreamingClient;
    const res = await runAgentTurn(id, "hi", { client, model: "claude-opus-5-5", effort: "medium" });
    expect(res.kind).toBe("auth");
    const b = useBuilds.getState().builds[id];
    expect(b.conversation.display.at(-1)?.error?.kind).toBe("auth");
  });

  it("stops on refusal without running tools", async () => {
    const id = freshBuild();
    const client = scripted([{ stop_reason: "refusal", content: [] }]);
    const res = await runAgentTurn(id, "hi", { client, model: "claude-opus-5-5", effort: "medium" });
    expect(res.kind).toBe("refusal");
  });

  it("never stores empty or refused assistant turns, so the next turn sends valid history", async () => {
    const id = freshBuild();
    await runAgentTurn(id, "hi", { client: scripted([{ stop_reason: "refusal", content: [] }]), model: "m", effort: "medium" });
    await runAgentTurn(id, "again", { client: scripted([{ stop_reason: "end_turn", content: [] }]), model: "m", effort: "medium" });
    const api = useBuilds.getState().builds[id].conversation.api as { role: string; content: unknown[] }[];
    expect(api.every((m) => m.role === "user" || m.content.length > 0)).toBe(true);
    expect(api.filter((m) => m.role === "assistant")).toHaveLength(0);
  });

  it("drops a declined model's thinking and tool calls before the final fallback block", async () => {
    const id = freshBuild();
    const client = scripted([
      {
        stop_reason: "end_turn",
        content: [
          { type: "thinking", thinking: "", signature: "s" },
          { type: "tool_use", id: "pre", name: "add_note", input: { text: "should not run" } },
          { type: "fallback", from: { model: "a" }, to: { model: "b" } },
          { type: "text", text: "Here you go.", citations: null },
        ] as never,
      },
    ]);
    await runAgentTurn(id, "hi", { client, model: "m", effort: "medium" });
    const b = useBuilds.getState().builds[id];
    expect(b.notes).toHaveLength(0);
    const assistant = (b.conversation.api as { role: string; content: { type: string }[] }[]).find((m) => m.role === "assistant");
    expect(assistant?.content.map((c) => c.type)).toEqual(["fallback", "text"]);
  });
});

describe("assistant scoped to its own build", () => {
  beforeEach(() => installBridge());

  it("searching for a build that isn't on screen doesn't open the picker over another build", async () => {
    const a = freshBuild();
    const other = useBuilds.getState().create({ name: "Other", kind: "nas", useCase: "", budget: { target: 1, flexibility: "open" } });
    useBuilds.getState().setActive(other);
    useUI.setState((s) => ({ picker: { ...s.picker, open: false } }));
    const r = await executeTool("search_parts", { slot: "cpu", query: "ryzen" }, ctx(a));
    expect(r.isError).toBeFalsy();
    expect(useUI.getState().picker.open).toBe(false);
  });

  it("switching builds closes the picker and any open visual", () => {
    const a = freshBuild();
    useUI.setState((s) => ({ picker: { ...s.picker, open: true }, overlayVisualId: "v_x" }));
    const other = useBuilds.getState().create({ name: "Other", kind: "nas", useCase: "", budget: { target: 1, flexibility: "open" } });
    useBuilds.getState().setActive(a);
    useBuilds.getState().setActive(other);
    expect(useUI.getState().picker.open).toBe(false);
    expect(useUI.getState().overlayVisualId).toBeNull();
  });
});
