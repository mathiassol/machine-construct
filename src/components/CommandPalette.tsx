import { Hammer, LayoutGrid, MessageSquare, Plus, Settings, Trash2 } from "lucide-react";
import { KindIcon } from "@/components/common/KindIcon";
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandShortcut } from "@/components/ui/command";
import { SLOTS } from "@/domain/categories";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";

export function CommandPalette() {
  const open = useUI((s) => s.paletteOpen);
  const ui = useUI.getState();
  const { builds, order, activeId, setActive } = useBuilds();
  const run = (fn: () => void) => {
    ui.setPaletteOpen(false);
    fn();
  };

  return (
    <CommandDialog open={open} onOpenChange={ui.setPaletteOpen} title="Go to" description="Jump to a build or action">
      <CommandInput placeholder="Search builds and actions…" />
      <CommandList>
        <CommandEmpty>Nothing matches.</CommandEmpty>
        <CommandGroup heading="Actions">
          <CommandItem onSelect={() => run(() => ui.setWizardOpen(true))}>
            <Plus /> New build <CommandShortcut>Ctrl N</CommandShortcut>
          </CommandItem>
          <CommandItem onSelect={() => run(() => setActive(null))}>
            <LayoutGrid /> All builds
          </CommandItem>
          {activeId && (
            <CommandItem onSelect={() => run(() => { ui.setChatOpen(true); setTimeout(() => document.getElementById("chat-composer")?.focus(), 30); })}>
              <MessageSquare /> Ask the assistant <CommandShortcut>Ctrl /</CommandShortcut>
            </CommandItem>
          )}
          {activeId && (
            <CommandItem onSelect={() => run(() => ui.setTab("guide"))}>
              <Hammer /> Open the build guide
            </CommandItem>
          )}
          {activeId && (
            <CommandItem onSelect={() => run(() => ui.askDelete(activeId))}>
              <Trash2 /> Delete this build…
            </CommandItem>
          )}
          <CommandItem onSelect={() => run(() => ui.setSettingsOpen(true))}>
            <Settings /> Settings
          </CommandItem>
        </CommandGroup>
        {activeId && (
          <CommandGroup heading="Choose a part">
            {SLOTS.filter((s) => s.slot !== "other").map((s) => (
              <CommandItem key={s.slot} onSelect={() => run(() => void ui.openPicker(s.slot).catch(() => {}))}>
                {s.label}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {order.length > 0 && (
          <CommandGroup heading="Builds">
            {order.map((id) => (
              <CommandItem key={id} value={`${builds[id]?.name} ${id}`} onSelect={() => run(() => setActive(id))}>
                {builds[id] && <KindIcon kind={builds[id].kind} />}
                {builds[id]?.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}
