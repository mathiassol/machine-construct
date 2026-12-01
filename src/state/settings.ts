import { create } from "zustand";
import { getBridge, type Settings } from "@/lib/bridge";

interface SettingsState extends Required<Pick<Settings, "depth" | "theme" | "provider">> {
  apiKey: string;
  onboarded: boolean;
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
  loaded: false,
  async load() {
    const s = await (await getBridge()).getSettings();
    set({
      provider: s.provider ?? "api",
      apiKey: s.apiKey ?? "",
      depth: s.depth ?? "balanced",
      theme: s.theme ?? "dark",
      onboarded: s.onboarded ?? false,
      loaded: true,
    });
  },
  async save(patch) {
    set(patch as Partial<SettingsState>);
    const { provider, apiKey, depth, theme, onboarded } = get();
    await (await getBridge()).saveSettings({ provider, apiKey, depth, theme, onboarded });
  },
}));
