import type { CliBridge } from "@/agent/cliTurn";
import { isTauri } from "./bridge";

export interface CliStatus {
  found: boolean;
  path?: string;
  version?: string;
  loggedIn?: boolean;
  authMethod?: string | null;
  subscriptionType?: string | null;
  unavailable?: boolean;
}

/** Bridge to the user's own Claude Code via the Rust side (desktop app only). */
export const tauriCliBridge: CliBridge = {
  async listen(h) {
    const { listen } = await import("@tauri-apps/api/event");
    const offs = await Promise.all([
      listen<{ turnId: string; line: string }>("assistant-cli-event", (e) => h.onEvent(e.payload.turnId, e.payload.line)),
      listen<{ turnId: string; code: number | null; stderr: string }>("assistant-cli-exit", (e) => h.onExit(e.payload.turnId, e.payload.code, e.payload.stderr ?? "")),
      listen<{ turnId: string; callId: string; name: string; arguments: unknown }>("assistant-cli-tool", (e) =>
        h.onTool(e.payload.turnId, e.payload.callId, e.payload.name, e.payload.arguments),
      ),
    ]);
    return () => offs.forEach((off) => off());
  },
  async start(p) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("assistant_cli_start", {
      turnId: p.turnId,
      message: p.message,
      systemPrompt: p.systemPrompt,
      tools: p.tools,
      sessionId: p.sessionId,
      resume: p.resume,
      effort: p.effort,
      model: p.model ?? null,
    });
  },
  async cancel(turnId) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("assistant_cli_cancel", { turnId });
  },
  async toolResult(callId, content, isError) {
    const { invoke } = await import("@tauri-apps/api/core");
    await invoke("assistant_cli_tool_result", { callId, content, isError });
  },
};

export async function cliStatus(): Promise<CliStatus> {
  if (!isTauri()) return { found: false, unavailable: true };
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<CliStatus>("assistant_cli_status");
}

export async function cliLogin(): Promise<void> {
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("assistant_cli_login");
}
