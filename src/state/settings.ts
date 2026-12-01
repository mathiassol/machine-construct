import { create } from "zustand";
import { getBridge, type Settings } from "@/lib/bridge";

interface SettingsState extends Required<Pick<Settings, "depth" | "theme">> {
  apiKey: string;
  onboarded: boolean;
  loaded: boolean;
  load(): Promise<void>;
  save(patch: Partial<Settings>): Promise<void>;
}

export const useSettings = create<SettingsState>()((set, get) => ({
  apiKey: "",
  depth: "balanced",
  theme: "dark",
  onboarded: false,
  loaded: false,
  async load() {
    const s = await (await getBridge()).getSettings();
    set({
      apiKey: s.apiKey ?? "",
      depth: s.depth ?? "balanced",
      theme: s.theme ?? "dark",
      onboarded: s.onboarded ?? false,
      loaded: true,
    });
  },
  async save(patch) {
    set(patch as Partial<SettingsState>);
    const { apiKey, depth, theme, onboarded } = get();
    await (await getBridge()).saveSettings({ apiKey, depth, theme, onboarded });
  },
}));
