import { uid } from "@/domain/buildOps";
import { useBuilds } from "@/state/builds";
import { initialCliState, reduceCliEvent, type CliState } from "./cliEvents";
import { executeTool } from "./executor";
import { CLI_SYSTEM_PROMPT } from "./prompt";
import { startDisplayTurn, type TurnResult } from "./session";
import { buildSnapshot } from "./snapshot";
import { CLIENT_TOOLS } from "./tools";

export interface CliStartParams {
  turnId: string;
  message: { role: "user"; content: { type: "text"; text: string }[] };
  systemPrompt: string;
  tools: { name: string; description?: string; input_schema: unknown }[];
  sessionId: string;
  resume: boolean;
  effort: "low" | "medium" | "high";
  model?: string;
}

export interface CliHandlers {
  onEvent(turnId: string, line: string): void;
  onExit(turnId: string, code: number | null, stderr: string): void;
  onTool(turnId: string, callId: string, name: string, args: unknown): void;
}

/** Transport to the user's own Claude Code, implemented by the Rust side in the app. */
export interface CliBridge {
  listen(h: CliHandlers): Promise<() => void>;
  start(p: CliStartParams): Promise<void>;
  cancel(turnId: string): Promise<void>;
  toolResult(callId: string, content: string, isError: boolean): Promise<void>;
}

const MISSING_SESSION = /no conversation found|session.*not found|no session/i;

function friendlyExit(code: number | null, stderr: string): TurnResult {
  const tail = stderr.trim().split("\n").filter(Boolean).slice(-1)[0] ?? "";
  if (/not logged in|\/login|authenticat/i.test(stderr)) return { kind: "auth", message: "Sign in to your Claude account in Settings to use the assistant." };
  return { kind: "error", message: `The assistant stopped unexpectedly${code != null ? ` (code ${code})` : ""}${tail ? `: ${tail.slice(0, 160)}` : "."}` };
}

/** One user turn through the user's own Claude subscription (headless Claude Code). */
export async function runCliTurn(
  buildId: string,
  userText: string,
  deps: { bridge: CliBridge; effort: "low" | "medium" | "high"; model?: string },
  opts: { hiddenUser?: boolean } = {},
): Promise<TurnResult> {
  const build = useBuilds.getState().builds[buildId];
  if (!build) return { kind: "error", message: "Build not found." };
  const turn = startDisplayTurn(buildId, userText, opts);
  const message: CliStartParams["message"] = {
    role: "user",
    content: [
      { type: "text", text: buildSnapshot(build) },
      { type: "text", text: userText },
    ],
  };
  const tools = CLIENT_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.input_schema }));
  let state: CliState = initialCliState();

  const attempt = (sessionId: string, resume: boolean) =>
    new Promise<{ code: number | null; stderr: string; sawEvents: boolean }>((resolve, reject) => {
      const turnId = uid("t_");
      let sawEvents = false;
      let unlisten: (() => void) | null = null;
      const onAbort = () => void deps.bridge.cancel(turnId);
      turn.abort.signal.addEventListener("abort", onAbort);

      deps.bridge
        .listen({
          onEvent(id, line) {
            if (id !== turnId) return;
            let ev: unknown;
            try {
              ev = JSON.parse(line);
            } catch {
              return;
            }
            sawEvents = true;
            const prevTexts = state.texts.length;
            state = reduceCliEvent(state, ev);
            if (state.sessionId) useBuilds.getState().update(buildId, (d) => void (d.conversation.cli = { sessionId: state.sessionId! }));
            turn.setLive(state.live);
            if (state.texts.length !== prevTexts) turn.setText(state.texts.join("\n\n"));
            for (const a of state.webActivities) turn.onActivity(a);
          },
          onTool(id, callId, name, args) {
            if (id !== turnId) return;
            sawEvents = true;
            void (async () => {
              if (name === "suggest_replies") turn.setSuggestions((args as { options?: unknown })?.options);
              const r = await executeTool(name, args, { buildId, onActivity: turn.onActivity });
              await deps.bridge.toolResult(callId, r.content, !!r.isError);
            })();
          },
          onExit(id, code, stderr) {
            if (id !== turnId) return;
            turn.abort.signal.removeEventListener("abort", onAbort);
            unlisten?.();
            resolve({ code, stderr, sawEvents });
          },
        })
        .then((u) => {
          unlisten = u;
          const params: CliStartParams = { turnId, message, systemPrompt: CLI_SYSTEM_PROMPT, tools, sessionId, resume, effort: deps.effort, model: deps.model };
          return deps.bridge.start(params);
        })
        .catch((e) => {
          turn.abort.signal.removeEventListener("abort", onAbort);
          unlisten?.();
          reject(e);
        });
    });

  let result: TurnResult = { kind: "ok" };
  try {
    const stored = build.conversation.cli?.sessionId;
    let exit = await attempt(stored ?? crypto.randomUUID(), !!stored);
    if (stored && !state.result && MISSING_SESSION.test(exit.stderr)) {
      // The stored session is gone (e.g. Claude Code data cleared): continue in a fresh one.
      const fresh = crypto.randomUUID();
      useBuilds.getState().update(buildId, (d) => void (d.conversation.cli = { sessionId: fresh }));
      state = initialCliState();
      exit = await attempt(fresh, false);
    }
    if (turn.abort.signal.aborted) result = { kind: "ok" };
    else result = state.result ?? (exit.code === 0 ? { kind: "ok" } : friendlyExit(exit.code, exit.stderr));
  } catch (e) {
    result = { kind: "error", message: e instanceof Error ? e.message : String(e) };
  } finally {
    turn.finish(result, state.texts.join("\n\n"));
  }
  return result;
}
