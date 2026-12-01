import fs from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import type { Bridge } from "@/lib/bridge";
import { setBridge } from "@/lib/bridge";
import { useBuilds } from "@/state/builds";
import { initialCliState, reduceCliEvent } from "../cliEvents";
import { runCliTurn, type CliBridge, type CliStartParams } from "../cliTurn";

const sample = fs
  .readFileSync(path.join(import.meta.dirname, "fixtures", "cli-sample.jsonl"), "utf8")
  .trim()
  .split("\n")
  .map((l) => JSON.parse(l));

describe("reduceCliEvent", () => {
  it("captures the session, streams text and finishes on a real sample", () => {
    let s = initialCliState();
    const lives: string[] = [];
    for (const e of sample) {
      s = reduceCliEvent(s, e);
      lives.push(s.live);
    }
    expect(s.sessionId).toBe("2f9d6c1e-0b7a-4c3e-9f1a-5d2b8e7c4a10");
    expect(s.texts.join("")).toBe("Ready when you are.");
    expect(lives.some((l) => l.length > 0 && l.length < "Ready when you are.".length)).toBe(true); // streamed in pieces
    expect(s.result).toEqual({ kind: "ok" });
  });

  it("turns the built-in web search into an activity and marks it done", () => {
    let s = initialCliState();
    s = reduceCliEvent(s, { type: "assistant", message: { content: [{ type: "tool_use", id: "w1", name: "WebSearch", input: { query: "rtx 5070 pris" } }] } });
    expect(s.webActivities[0]).toMatchObject({ kind: "web", status: "running", detail: "rtx 5070 pris" });
    s = reduceCliEvent(s, { type: "user", message: { content: [{ type: "tool_result", tool_use_id: "w1", content: "…" }] } });
    expect(s.webActivities[0].status).toBe("done");
  });

  it("maps sign-in failures to an auth result", () => {
    const s = reduceCliEvent(initialCliState(), { type: "result", subtype: "success", is_error: true, result: "Not logged in · Please run /login" });
    expect(s.result?.kind).toBe("auth");
    const e = reduceCliEvent(initialCliState(), { type: "result", subtype: "error_during_execution", is_error: true, result: "boom" });
    expect(e.result?.kind).toBe("error");
  });
});

function fakeCli(script: (p: CliStartParams, emit: { event(e: unknown): void; tool(name: string, args: unknown): Promise<{ content: string; isError: boolean }>; exit(code: number, stderr?: string): void }) => Promise<void>) {
  const starts: CliStartParams[] = [];
  let onEvent: ((turnId: string, line: string) => void) | null = null;
  let onExit: ((turnId: string, code: number | null, stderr: string) => void) | null = null;
  let onTool: ((turnId: string, callId: string, name: string, args: unknown) => void) | null = null;
  const results = new Map<string, (r: { content: string; isError: boolean }) => void>();
  const bridge: CliBridge = {
    async listen(h) {
      onEvent = h.onEvent;
      onExit = h.onExit;
      onTool = h.onTool;
      return () => {};
    },
    async start(p) {
      starts.push(p);
      const emit = {
        event: (e: unknown) => onEvent!(p.turnId, JSON.stringify(e)),
        tool: (name: string, args: unknown) =>
          new Promise<{ content: string; isError: boolean }>((resolve) => {
            const callId = `${p.turnId}-${results.size}`;
            results.set(callId, resolve);
            onTool!(p.turnId, callId, name, args);
          }),
        exit: (code: number, stderr = "") => onExit!(p.turnId, code, stderr),
      };
      void script(p, emit);
    },
    async cancel() {},
    async toolResult(callId, content, isError) {
      results.get(callId)?.({ content, isError });
    },
  };
  return { bridge, starts };
}

describe("runCliTurn", () => {
  beforeEach(() => {
    setBridge({ saveBuild: async () => {} } as unknown as Bridge);
    useBuilds.setState({ builds: {}, order: [], activeId: null, loaded: true });
  });

  it("runs app tools requested over MCP, shows the reply, and resumes the same session next turn", async () => {
    const id = useBuilds.getState().create({ name: "T", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    const { bridge, starts } = fakeCli(async (p, emit) => {
      emit.event({ type: "system", subtype: "init", session_id: p.sessionId });
      const r = await emit.tool("add_note", { text: "Quiet matters" });
      expect(r.isError).toBe(false);
      emit.event({ type: "assistant", message: { content: [{ type: "text", text: "Noted." }] } });
      emit.event({ type: "result", subtype: "success", is_error: false, result: "Noted.", session_id: p.sessionId });
      emit.exit(0);
    });
    const res = await runCliTurn(id, "Keep it quiet", { bridge, effort: "medium" });
    expect(res.kind).toBe("ok");
    const b = useBuilds.getState().builds[id];
    expect(b.notes[0].text).toBe("Quiet matters");
    expect(b.conversation.display.at(-1)?.text).toBe("Noted.");
    expect(b.conversation.display.at(-1)?.activity?.[0]).toMatchObject({ kind: "note", status: "done" });
    expect(starts[0].resume).toBe(false);
    expect((starts[0].message.content as { text: string }[])[0].text).toContain("<build_state>");
    expect(starts[0].tools.map((t) => t.name)).toContain("add_part");

    await runCliTurn(id, "And cheaper?", { bridge, effort: "medium" });
    expect(starts[1].resume).toBe(true);
    expect(starts[1].sessionId).toBe(starts[0].sessionId);
  });

  it("starts a fresh session when the stored one can't be resumed", async () => {
    const id = useBuilds.getState().create({ name: "T", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    useBuilds.getState().update(id, (d) => void (d.conversation.cli = { sessionId: "3a1f7e2b-0000-4000-8000-000000000001" }));
    const { bridge, starts } = fakeCli(async (p, emit) => {
      if (p.resume) {
        emit.exit(1, "No conversation found with session ID: 3a1f7e2b-0000-4000-8000-000000000001");
        return;
      }
      emit.event({ type: "assistant", message: { content: [{ type: "text", text: "Hi." }] } });
      emit.event({ type: "result", subtype: "success", is_error: false, result: "Hi." });
      emit.exit(0);
    });
    const res = await runCliTurn(id, "hello", { bridge, effort: "low" });
    expect(res.kind).toBe("ok");
    expect(starts).toHaveLength(2);
    expect(starts[1].resume).toBe(false);
    expect(starts[1].sessionId).not.toBe("3a1f7e2b-0000-4000-8000-000000000001");
    expect(useBuilds.getState().builds[id].conversation.cli?.sessionId).toBe(starts[1].sessionId);
  });

  it("reports a missing install or crash as an error on the message", async () => {
    const id = useBuilds.getState().create({ name: "T", kind: "gaming", useCase: "", budget: { target: 1, flexibility: "open" } });
    const bridge: CliBridge = {
      listen: async () => () => {},
      start: async () => {
        throw new Error("Claude Code isn't installed on this computer.");
      },
      cancel: async () => {},
      toolResult: async () => {},
    };
    const res = await runCliTurn(id, "hi", { bridge, effort: "low" });
    expect(res.kind).toBe("error");
    expect(useBuilds.getState().builds[id].conversation.display.at(-1)?.error?.message).toMatch(/isn't installed/);
  });
});
