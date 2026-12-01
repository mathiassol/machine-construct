import { create } from "zustand";
import { getBridge, type Settings } from "@/lib/bridge";
import { cliStatus } from "@/lib/cliBridge";

interface SettingsState extends Required<Pick<Settings, "depth" | "theme" | "provider">> {
  apiKey: string;
  onboarded: boolean;
  nativeTitlebar: boolean;
  loaded: boolean;
  load(): Promise<void>;
  save(patch: Partial<Settings>): Promise<void>;
}

export const useSettings = create<SettingsState>()((set, get) => ({
  provider: "api",
  apiKey: "",
  depth: "balanced",
  theme: "dark",
  onboarded: false,
  nativeTitlebar: false,
  loaded: false,
  async load() {
    const s = await (await getBridge()).getSettings();
    set({
      provider: s.provider ?? "api",
      apiKey: s.apiKey ?? "",
      depth: s.depth ?? "balanced",
      theme: s.theme ?? "dark",
      onboarded: s.onboarded ?? false,
      nativeTitlebar: s.nativeTitlebar ?? false,
      loaded: true,
    });
    // First run without a key: use the person's own Claude plan if Claude Code is signed in.
    if (!s.provider && !s.apiKey) {
      void cliStatus()
        .then((st) => {
          if (st.found && st.loggedIn && !get().apiKey) void get().save({ provider: "subscription" });
        })
        .catch(() => {});
    }
  },
  async save(patch) {
    set(patch as Partial<SettingsState>);
    const { provider, apiKey, depth, theme, onboarded, nativeTitlebar } = get();
    await (await getBridge()).saveSettings({ provider, apiKey, depth, theme, onboarded, nativeTitlebar });
  },
}));
