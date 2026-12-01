import { tauriCliBridge } from "@/lib/cliBridge";
import { useChat } from "@/state/chat";
import { useSettings } from "@/state/settings";
import { runCliTurn } from "./cliTurn";
import { createClient, MODEL, runAgentTurn, type Effort, type StreamingClient, type TurnResult } from "./loop";

const EFFORT: Record<"quick" | "balanced" | "thorough", Effort> = { quick: "low", balanced: "medium", thorough: "high" };

let cached: { key: string; client: StreamingClient } | null = null;
function clientFor(key: string): StreamingClient {
  if (!cached || cached.key !== key) cached = { key, client: createClient(key) };
  return cached.client;
}

/** Whether the chosen connection is configured enough to try a turn. */
export function assistantReady(): boolean {
  const s = useSettings.getState();
  return s.provider === "subscription" || s.apiKey.trim().length > 0;
}

/** Send a user message to the build's assistant session, through the chosen connection. */
export async function sendMessage(buildId: string, text: string, opts: { hiddenUser?: boolean } = {}): Promise<TurnResult> {
  const { apiKey, depth, provider } = useSettings.getState();
  if (useChat.getState().streaming[buildId]) return { kind: "error", message: "Already working on it." };
  if (provider === "subscription") {
    return runCliTurn(buildId, text.trim(), { bridge: tauriCliBridge, effort: EFFORT[depth] }, opts);
  }
  if (!apiKey.trim()) return { kind: "auth", message: "Add your assistant key in Settings to start." };
  return runAgentTurn(buildId, text.trim(), { client: clientFor(apiKey.trim()), model: MODEL, effort: EFFORT[depth] }, opts);
}

export function draftPrompt(): string {
  return "Draft a complete first version of this build for me. Fill every essential slot within the budget, check compatibility, then tell me briefly what you chose and why.";
}
