import { nowIso, uid } from "@/domain/buildOps";
import type { Activity, ChatMessage } from "@/domain/types";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";

export type TurnResult = { kind: "ok" } | { kind: "auth" | "error" | "refusal"; message: string };

/**
 * The visible side of one assistant turn, shared by every provider: the user and assistant chat
 * messages, live text, activity chips, suggestions and the final error state.
 */
export function startDisplayTurn(buildId: string, userText: string, opts: { hiddenUser?: boolean } = {}) {
  const store = useBuilds.getState;
  const assistantId = uid("m_");
  const userMsg: ChatMessage = { id: uid("m_"), role: "user", text: userText, createdAt: nowIso(), hidden: opts.hiddenUser };
  const assistantMsg: ChatMessage = { id: assistantId, role: "assistant", text: "", activity: [], createdAt: nowIso() };
  store().update(buildId, (d) => {
    d.conversation.display.push(userMsg, assistantMsg);
  });

  const patch = (fn: (m: ChatMessage) => void) =>
    store().update(buildId, (d) => {
      const m = d.conversation.display.find((x) => x.id === assistantId);
      if (m) fn(m as ChatMessage);
    });

  const abort = new AbortController();
  useChat.getState().setStreaming(buildId, true, abort);
  useChat.getState().setLive(buildId, { messageId: assistantId, text: "" });

  return {
    assistantId,
    abort,
    onActivity(a: Activity) {
      patch((m) => {
        const list = (m.activity ??= []);
        const i = list.findIndex((x) => x.id === a.id);
        if (i >= 0) list[i] = a;
        else list.push(a);
      });
    },
    setLive(text: string) {
      useChat.getState().setLive(buildId, { messageId: assistantId, text });
    },
    setText(text: string) {
      patch((m) => void (m.text = text));
    },
    setSuggestions(options: unknown) {
      if (Array.isArray(options)) patch((m) => void (m.suggestions = options.filter((o) => typeof o === "string").slice(0, 4)));
    },
    finish(result: TurnResult, text: string) {
      patch((m) => {
        m.text = text;
        if (result.kind !== "ok") m.error = { kind: result.kind, message: result.message };
        for (const a of m.activity ?? []) if (a.status === "running") a.status = "done";
      });
      useChat.getState().setLive(buildId, undefined);
      useChat.getState().setStreaming(buildId, false);
    },
  };
}

export type DisplayTurn = ReturnType<typeof startDisplayTurn>;
