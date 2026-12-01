import { useEffect } from "react";
import { Toaster } from "sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { Sidebar } from "@/components/layout/Sidebar";
import { TitleBar } from "@/components/layout/TitleBar";
import { Overview } from "@/components/overview/Overview";
import { Workspace } from "@/components/workspace/Workspace";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { NewBuildWizard } from "@/components/wizard/NewBuildWizard";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { CommandPalette } from "@/components/CommandPalette";
import { DeleteBuildDialog } from "@/components/DeleteBuildDialog";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { useActiveBuild, useBuilds } from "@/state/builds";
import { useSettings } from "@/state/settings";
import { useUI } from "@/state/ui";

function useTheme() {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    const apply = () => {
      const dark = theme === "dark" || (theme === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
      document.documentElement.classList.toggle("dark", dark);
    };
    apply();
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      const ui = useUI.getState();
      if (mod && e.key.toLowerCase() === "k") {
        e.preventDefault();
        ui.setPaletteOpen(!ui.paletteOpen);
      } else if (mod && e.key.toLowerCase() === "n") {
        e.preventDefault();
        ui.setWizardOpen(true);
      } else if (mod && e.key === "/") {
        e.preventDefault();
        ui.setChatOpen(true);
        setTimeout(() => document.getElementById("chat-composer")?.focus(), 30);
      } else if (mod && e.key.toLowerCase() === "b") {
        e.preventDefault();
        ui.toggleSidebar();
      } else if (e.key === "Escape") {
        if (ui.overlayVisualId) ui.showVisual(null);
        else if (ui.picker.open) ui.closePicker();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

export default function App() {
  const build = useActiveBuild();
  const chatOpen = useUI((s) => s.chatOpen);

  useEffect(() => {
    void useSettings.getState().load();
    void useBuilds.getState().load();
  }, []);
  useTheme();
  useShortcuts();

  return (
    <TooltipProvider delayDuration={300}>
      <div className="flex h-full w-full flex-col overflow-hidden">
      <TitleBar />
      <div className="flex min-h-0 w-full flex-1 overflow-hidden">
        <Sidebar />
        <ErrorBoundary key={build?.id ?? "overview"}>
          <main className="relative flex min-w-0 flex-1 flex-col">{build ? <Workspace build={build} /> : <Overview />}</main>
          {build && chatOpen && <ChatPanel build={build} />}
        </ErrorBoundary>
      </div>
      </div>
      <NewBuildWizard />
      <SettingsDialog />
      <CommandPalette />
      <DeleteBuildDialog />
      <Toaster position="bottom-center" theme="system" toastOptions={{ className: "!bg-popover !text-popover-foreground !border-border" }} />
    </TooltipProvider>
  );
}
