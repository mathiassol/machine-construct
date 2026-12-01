import { create } from "zustand";

/** Ephemeral per-build chat runtime (the conversation itself is persisted on the build). */
interface ChatRuntime {
  streaming: Record<string, boolean>;
  /** Text of the assistant message currently streaming, per build. */
  live: Record<string, { messageId: string; text: string } | undefined>;
  aborts: Record<string, AbortController | undefined>;
  drafts: Record<string, string>;
  setStreaming(buildId: string, on: boolean, abort?: AbortController): void;
  setLive(buildId: string, live?: { messageId: string; text: string }): void;
  setDraft(buildId: string, text: string): void;
  stop(buildId: string): void;
}

export const useChat = create<ChatRuntime>()((set, get) => ({
  streaming: {},
  live: {},
  aborts: {},
  drafts: {},
  setStreaming: (buildId, on, abort) =>
    set((s) => ({ streaming: { ...s.streaming, [buildId]: on }, aborts: { ...s.aborts, [buildId]: on ? abort : undefined } })),
  setLive: (buildId, live) => set((s) => ({ live: { ...s.live, [buildId]: live } })),
  setDraft: (buildId, text) => set((s) => ({ drafts: { ...s.drafts, [buildId]: text } })),
  stop(buildId) {
    get().aborts[buildId]?.abort();
  },
}));
