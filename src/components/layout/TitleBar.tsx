import { Copy, Minus, Square, X } from "lucide-react";
import { useEffect, useState } from "react";
import { LogoMark } from "@/components/brand";
import { isTauri } from "@/lib/bridge";
import { cn } from "@/lib/utils";
import { useActiveBuild } from "@/state/builds";
import { useUI } from "@/state/ui";

export interface Chrome {
  custom: boolean;
  platform: "windows" | "macos" | "linux";
}

/** Ask the desktop side which title bar the running window uses. */
export function useChrome() {
  const chrome = useUI((s) => s.chrome);
  useEffect(() => {
    if (chrome || !isTauri()) return;
    void import("@tauri-apps/api/core").then(({ invoke }) =>
      invoke<Chrome>("window_chrome")
        .then((c) => useUI.setState({ chrome: c }))
        .catch(() => useUI.setState({ chrome: { custom: false, platform: "windows" } })),
    );
  }, [chrome]);
  return chrome;
}

function WindowButton({ label, onClick, danger, children }: { label: string; onClick(): void; danger?: boolean; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn("flex h-full w-[46px] items-center justify-center text-muted-foreground transition-colors hover:bg-accent hover:text-foreground", danger && "hover:bg-[#e81123] hover:text-white")}
    >
      {children}
    </button>
  );
}

export function TitleBar() {
  const chrome = useChrome();
  const build = useActiveBuild();
  const [maximized, setMaximized] = useState(false);

  useEffect(() => {
    if (!chrome?.custom || chrome.platform === "macos") return;
    let off: (() => void) | undefined;
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      const w = getCurrentWindow();
      setMaximized(await w.isMaximized());
      off = await w.onResized(async () => setMaximized(await w.isMaximized()));
    });
    return () => off?.();
  }, [chrome]);

  if (!chrome?.custom) return null;
  const win = () => import("@tauri-apps/api/window").then(({ getCurrentWindow }) => getCurrentWindow());
  const mac = chrome.platform === "macos";

  return (
    // Above dialog overlays (z-50) and clickable even while a modal disables the page: window
    // controls must always work.
    <div data-tauri-drag-region className={cn("pointer-events-auto relative z-[60] flex h-9 shrink-0 select-none items-center border-b bg-panel", mac ? "pl-[78px]" : "pl-3")}>
      <div data-tauri-drag-region className="flex items-center gap-2">
        <LogoMark className="pointer-events-none size-[18px] text-foreground" />
        <span data-tauri-drag-region className="text-[12.5px] font-semibold tracking-tight">
          Machine Construct
        </span>
      </div>
      <div data-tauri-drag-region className="min-w-0 flex-1 truncate px-4 text-center text-[12px] text-muted-foreground">
        {build?.name}
      </div>
      {!mac && (
        <div className="flex h-full">
          <WindowButton label="Minimise" onClick={() => void win().then((w) => w.minimize())}>
            <Minus className="size-4" />
          </WindowButton>
          <WindowButton label={maximized ? "Restore" : "Maximise"} onClick={() => void win().then((w) => w.toggleMaximize())}>
            {maximized ? <Copy className="size-3.5 -scale-x-100" /> : <Square className="size-3.5" />}
          </WindowButton>
          <WindowButton label="Close" danger onClick={() => void win().then((w) => w.close())}>
            <X className="size-4" />
          </WindowButton>
        </div>
      )}
    </div>
  );
}
