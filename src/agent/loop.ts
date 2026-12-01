import Anthropic from "@anthropic-ai/sdk";
import { nowIso, uid } from "@/domain/buildOps";
import type { Activity, ChatMessage } from "@/domain/types";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";
import { executeTool } from "./executor";
import { SYSTEM_PROMPT } from "./prompt";
import { buildSnapshot } from "./snapshot";
import { TOOLS } from "./tools";

type Msg = Anthropic.Beta.BetaMessageParam;
type StreamParams = Anthropic.Beta.Messages.MessageCreateParamsStreaming;

export interface StreamingClient {
  beta: { messages: { stream: Anthropic["beta"]["messages"]["stream"] } };
}

export type Effort = "low" | "medium" | "high";

export interface TurnDeps {
  client: StreamingClient;
  model: string;
  effort: Effort;
  signal?: AbortSignal;
}

export type TurnResult = { kind: "ok" } | { kind: "auth" | "error" | "refusal"; message: string };

const MAX_ITERATIONS = 24;
export const MODEL = "claude-opus-5-5";

export function createClient(apiKey: string): StreamingClient {
  return new Anthropic({ apiKey, dangerouslyAllowBrowser: true, maxRetries: 2 });
}

function friendlyError(e: unknown): TurnResult {
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) {
    return { kind: "auth", message: "The assistant key was rejected. Check it in Settings." };
  }
  if (e instanceof Anthropic.RateLimitError) return { kind: "error", message: "The assistant is busy right now. Try again in a moment." };
  if (e instanceof Anthropic.APIConnectionError) return { kind: "error", message: "Can't reach the assistant. Check your internet connection." };
  if (e instanceof Anthropic.InternalServerError) return { kind: "error", message: "The assistant is overloaded. Try again shortly." };
  if (e instanceof Anthropic.APIError) return { kind: "error", message: `The assistant couldn't answer (${e.status ?? "error"}).` };
  return { kind: "error", message: e instanceof Error ? e.message : "Something went wrong." };
}

/** Make sure history never ends with tool_use blocks that lack results. */
function sealHistory(messages: Msg[]): Msg[] {
  const last = messages.at(-1);
  if (last?.role !== "assistant" || typeof last.content === "string") return messages;
  const pending = last.content.filter((b): b is Anthropic.Beta.BetaToolUseBlockParam => b.type === "tool_use");
  if (!pending.length) return messages;
  return [
    ...messages,
    { role: "user", content: pending.map((b) => ({ type: "tool_result" as const, tool_use_id: b.id, content: "Interrupted by the user.", is_error: true })) },
  ];
}

/**
 * One user turn: stream the model, run client tools against the app state, loop until the
 * model ends its turn. History is append-only and stored verbatim on the build.
 */
export async function runAgentTurn(buildId: string, userText: string, deps: TurnDeps, opts: { hiddenUser?: boolean } = {}): Promise<TurnResult> {
  const store = useBuilds.getState;
  const chat = useChat.getState();
  const build = store().builds[buildId];
  if (!build) return { kind: "error", message: "Build not found." };

  const assistantId = uid("m_");
  const userMsg: ChatMessage = { id: uid("m_"), role: "user", text: userText, createdAt: nowIso(), hidden: opts.hiddenUser };
  const assistantMsg: ChatMessage = { id: assistantId, role: "assistant", text: "", activity: [], createdAt: nowIso() };

  let messages: Msg[] = [
    ...(build.conversation.api as Msg[]),
    { role: "user", content: [{ type: "text", text: buildSnapshot(build) }, { type: "text", text: userText }] },
  ];

  const patchAssistant = (fn: (m: ChatMessage) => void) =>
    store().update(buildId, (d) => {
      const m = d.conversation.display.find((x) => x.id === assistantId);
      if (m) fn(m as ChatMessage);
    });
  const persistApi = () =>
    store().update(buildId, (d) => {
      d.conversation.api = messages as never;
    });

  store().update(buildId, (d) => {
    d.conversation.display.push(userMsg, assistantMsg);
  });

  const onActivity = (a: Activity) =>
    patchAssistant((m) => {
      const list = (m.activity ??= []);
      const i = list.findIndex((x) => x.id === a.id);
      if (i >= 0) list[i] = a;
      else list.push(a);
    });

  const texts: string[] = [];
  const abort = new AbortController();
  deps.signal?.addEventListener("abort", () => abort.abort());
  chat.setStreaming(buildId, true, abort);
  chat.setLive(buildId, { messageId: assistantId, text: "" });

  let result: TurnResult = { kind: "ok" };
  try {
    for (let i = 0; i < MAX_ITERATIONS; i++) {
      const params = {
        model: deps.model,
        max_tokens: 32000,
        system: [{ type: "text", text: SYSTEM_PROMPT, cache_control: { type: "ephemeral" } }],
        tools: TOOLS,
        messages,
        thinking: { type: "adaptive" },
        output_config: { effort: deps.effort },
        context_management: { edits: [{ type: "compact_20260112" }] },
        betas: ["compact-2026-01-12", "server-side-fallback-2026-07-01"],
        fallbacks: "default",
        cache_control: { type: "ephemeral" },
      } as unknown as StreamParams;

      const stream = deps.client.beta.messages.stream(params, { signal: abort.signal });
      let current = "";
      const webActivities = new Map<string, Activity>();
      stream.on("text", (delta: string) => {
        current += delta;
        useChat.getState().setLive(buildId, { messageId: assistantId, text: [...texts, current].filter(Boolean).join("\n\n") });
      });
      stream.on("contentBlock", (block: Anthropic.Beta.BetaContentBlock) => {
        if (block.type === "server_tool_use" && block.name === "web_search") {
          const q = (block.input as { query?: string })?.query;
          const a: Activity = { id: uid("a_"), kind: "web", label: "Searching the web", detail: q, status: "running" };
          webActivities.set(block.id, a);
          onActivity(a);
        } else if (block.type === "web_search_tool_result") {
          const a = webActivities.get(block.tool_use_id);
          if (a) onActivity({ ...a, status: "done" });
        }
      });

      const message = await stream.finalMessage();
      messages = [...messages, { role: "assistant", content: message.content as Anthropic.Beta.BetaContentBlockParam[] }];
      const iterText = message.content
        .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      if (iterText) texts.push(iterText);
      patchAssistant((m) => {
        m.text = texts.join("\n\n");
      });
      persistApi();

      if (message.stop_reason === "refusal") {
        result = { kind: "refusal", message: "I can't help with that one." };
        break;
      }
      if (message.stop_reason === "pause_turn") continue;

      const toolUses = message.content.filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use");
      if (!toolUses.length) break;
      if (message.stop_reason === "max_tokens") {
        result = { kind: "error", message: "That answer got cut off. Try asking again." };
        break;
      }

      const results: Anthropic.Beta.BetaToolResultBlockParam[] = [];
      for (const tu of toolUses) {
        if (abort.signal.aborted) break;
        if (tu.name === "suggest_replies") {
          const opts2 = (tu.input as { options?: unknown })?.options;
          if (Array.isArray(opts2)) patchAssistant((m) => void (m.suggestions = opts2.filter((o) => typeof o === "string").slice(0, 4)));
        }
        const r = await executeTool(tu.name, tu.input, { buildId, onActivity });
        results.push({ type: "tool_result", tool_use_id: tu.id, content: r.content, ...(r.isError ? { is_error: true } : {}) });
      }
      if (abort.signal.aborted) break;
      messages = [...messages, { role: "user", content: results }];
      persistApi();
      if (i === MAX_ITERATIONS - 1) result = { kind: "error", message: "I stopped after many steps. Ask me to continue if needed." };
    }
  } catch (e) {
    if (!(e instanceof Anthropic.APIUserAbortError) && !abort.signal.aborted) {
      result = friendlyError(e);
    }
  } finally {
    messages = sealHistory(messages);
    persistApi();
    const final = result;
    patchAssistant((m) => {
      m.text = texts.join("\n\n");
      if (final.kind !== "ok") m.error = { kind: final.kind, message: final.message };
      for (const a of m.activity ?? []) if (a.status === "running") a.status = "done";
    });
    useChat.getState().setLive(buildId, undefined);
    useChat.getState().setStreaming(buildId, false);
  }
  return result;
}
