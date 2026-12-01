import type { Activity } from "@/domain/types";
import type { TurnResult } from "./session";

/** State folded from the headless CLI's stream-json events for one turn. */
export interface CliState {
  sessionId?: string;
  /** Completed text, one entry per assistant message. */
  texts: string[];
  /** Text visible right now: completed texts plus the message currently streaming. */
  live: string;
  current: string;
  webActivities: Activity[];
  result?: TurnResult;
}

export const initialCliState = (): CliState => ({ texts: [], live: "", current: "", webActivities: [] });

const AUTH_RE = /not logged in|please run \/login|invalid api key|authentication|oauth token|credentials/i;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Ev = any;

const join = (parts: string[]) => parts.filter(Boolean).join("\n\n");

export function reduceCliEvent(s: CliState, e: Ev): CliState {
  if (!e || typeof e !== "object") return s;
  switch (e.type) {
    case "system":
      if (e.subtype === "init" && e.session_id) return { ...s, sessionId: e.session_id };
      return s;
    case "stream_event": {
      const ev = e.event;
      if (ev?.type === "message_start") return { ...s, current: "" };
      if (ev?.type === "content_block_delta" && ev.delta?.type === "text_delta") {
        const current = s.current + ev.delta.text;
        return { ...s, current, live: join([...s.texts, current]) };
      }
      return s;
    }
    case "assistant": {
      const content: Ev[] = e.message?.content ?? [];
      const text = content
        .filter((b) => b.type === "text")
        .map((b) => b.text)
        .join("")
        .trim();
      const web = content
        .filter((b) => b.type === "tool_use" && b.name === "WebSearch")
        .map((b): Activity => ({ id: `web_${b.id}`, kind: "web", label: "Searching the web", detail: b.input?.query, status: "running" }));
      const texts = text ? [...s.texts, text] : s.texts;
      return { ...s, texts, current: "", live: join(texts), webActivities: [...s.webActivities, ...web] };
    }
    case "user": {
      const done = new Set<string>(
        (e.message?.content ?? []).filter((b: Ev) => b.type === "tool_result").map((b: Ev) => `web_${b.tool_use_id}`),
      );
      if (!done.size) return s;
      return { ...s, webActivities: s.webActivities.map((a) => (done.has(a.id) ? { ...a, status: "done" } : a)) };
    }
    case "result": {
      if (!e.is_error) return { ...s, result: { kind: "ok" } };
      const msg = String(e.result ?? e.subtype ?? "error");
      if (AUTH_RE.test(msg)) return { ...s, result: { kind: "auth", message: "Sign in to your Claude account in Settings to use the assistant." } };
      return { ...s, result: { kind: "error", message: `The assistant couldn't answer: ${msg.slice(0, 200)}` } };
    }
    default:
      return s;
  }
}
