import { LayoutGrid, PanelLeftClose, PanelLeftOpen, Plus, Settings } from "lucide-react";
import { LogoMark } from "@/components/brand";
import { BuildContextItems } from "@/components/common/BuildActions";
import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from "@/components/ui/context-menu";
import { BuildStatusDot } from "@/components/common/BuildStatusDot";
import { KindIcon } from "@/components/common/KindIcon";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { buildTotal } from "@/domain/buildOps";
import { compactKr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";
import { useUI } from "@/state/ui";

function NavButton({
  icon,
  label,
  active,
  collapsed,
  onClick,
  trailing,
}: {
  icon: React.ReactNode;
  label: string;
  active?: boolean;
  collapsed: boolean;
  onClick(): void;
  trailing?: React.ReactNode;
}) {
  const btn = (
    <button
      onClick={onClick}
      className={cn(
        "group flex h-8 w-full items-center gap-2.5 rounded-md px-2 text-left text-[13px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
        active && "bg-accent text-foreground",
        collapsed && "justify-center px-0",
      )}
    >
      <span className="flex size-4 shrink-0 items-center justify-center">{icon}</span>
      {!collapsed && <span className="min-w-0 flex-1 truncate">{label}</span>}
      {!collapsed && trailing}
    </button>
  );
  if (!collapsed) return btn;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{btn}</TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

export function Sidebar() {
  const { builds, order, activeId, setActive } = useBuilds();
  const collapsed = useUI((s) => s.sidebarCollapsed);
  const { toggleSidebar, setWizardOpen, setSettingsOpen } = useUI();
  const streaming = useChat((s) => s.streaming);
  const customChrome = useUI((s) => !!s.chrome?.custom);

  return (
    <aside
      className={cn(
        "flex shrink-0 flex-col border-r bg-panel transition-[width] duration-200",
        collapsed ? "w-[52px]" : "w-[232px]",
      )}
    >
      <div className={cn("flex h-12 items-center gap-2 px-3", collapsed && "justify-center px-0")}>
        {!customChrome && <LogoMark className="size-6 shrink-0 text-foreground" />}
        {!collapsed && <span className="flex-1 truncate text-[13px] font-semibold tracking-tight">{customChrome ? "" : "Machine Construct"}</span>}
        {!collapsed && (
          <button onClick={toggleSidebar} className="rounded p-1 text-muted-foreground hover:bg-accent hover:text-foreground" aria-label="Collapse sidebar">
            <PanelLeftClose className="size-4" />
          </button>
        )}
      </div>

      <div className="flex flex-col gap-0.5 px-2 pb-2">
        <NavButton icon={<Plus className="size-4" />} label="New build" collapsed={collapsed} onClick={() => setWizardOpen(true)} trailing={<kbd className="text-[11px] text-muted-foreground/70">Ctrl N</kbd>} />
        <NavButton icon={<LayoutGrid className="size-4" />} label="All builds" active={!activeId} collapsed={collapsed} onClick={() => setActive(null)} />
      </div>

      {!collapsed && order.length > 0 && <div className="px-4 pb-1 pt-3 text-[12px] text-muted-foreground">Builds</div>}
      <nav className="min-h-0 flex-1 overflow-y-auto px-2">
        <div className="flex flex-col gap-0.5">
          {order.map((id) => {
            const b = builds[id];
            if (!b) return null;
            return (
              <ContextMenu key={id}>
                <ContextMenuTrigger asChild>
                  <div>
              <NavButton
                icon={<KindIcon kind={b.kind} className={cn("size-4", streaming[id] && "text-trace")} />}
                label={b.name}
                active={activeId === id}
                collapsed={collapsed}
                onClick={() => setActive(id)}
                trailing={
                  <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                    {b.parts.length > 0 && compactKr(buildTotal(b))}
                    <BuildStatusDot build={b} />
                  </span>
                }
              />
                  </div>
                </ContextMenuTrigger>
                <ContextMenuContent className="w-44">
                  <BuildContextItems id={id} />
                </ContextMenuContent>
              </ContextMenu>
            );
          })}
        </div>
      </nav>

      <div className="flex flex-col gap-0.5 border-t p-2">
        {collapsed && <NavButton icon={<PanelLeftOpen className="size-4" />} label="Expand sidebar" collapsed onClick={toggleSidebar} />}
        <NavButton icon={<Settings className="size-4" />} label="Settings" collapsed={collapsed} onClick={() => setSettingsOpen(true)} />
      </div>
    </aside>
  );
}
