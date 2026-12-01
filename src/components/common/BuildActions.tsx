import { Copy, FolderOpen, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { ContextMenuItem, ContextMenuSeparator } from "@/components/ui/context-menu";
import { DropdownMenuItem, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";

export function renameBuild(id: string) {
  useBuilds.getState().setActive(id);
  setTimeout(() => {
    const el = document.getElementById("build-name-input") as HTMLInputElement | null;
    el?.focus();
    el?.select();
  }, 60);
}

function duplicate(id: string) {
  const copy = useBuilds.getState().duplicate(id);
  if (copy) toast("Build duplicated");
}

const ACTIONS = (id: string, withOpen: boolean) => [
  ...(withOpen ? [{ key: "open", icon: FolderOpen, label: "Open", run: () => useBuilds.getState().setActive(id) }] : []),
  { key: "rename", icon: Pencil, label: "Rename", run: () => renameBuild(id) },
  { key: "duplicate", icon: Copy, label: "Duplicate", run: () => duplicate(id) },
];

/** Items for a right-click menu on a build. */
export function BuildContextItems({ id }: { id: string }) {
  return (
    <>
      {ACTIONS(id, true).map((a) => (
        <ContextMenuItem key={a.key} onSelect={a.run}>
          <a.icon className="size-4" /> {a.label}
        </ContextMenuItem>
      ))}
      <ContextMenuSeparator />
      <ContextMenuItem variant="destructive" onSelect={() => useUI.getState().askDelete(id)}>
        <Trash2 className="size-4" /> Delete…
      </ContextMenuItem>
    </>
  );
}

/** Items for a "⋯" dropdown on a build. */
export function BuildDropdownItems({ id, withOpen = false }: { id: string; withOpen?: boolean }) {
  return (
    <>
      {ACTIONS(id, withOpen).map((a) => (
        <DropdownMenuItem key={a.key} onSelect={a.run}>
          <a.icon className="size-4" /> {a.label}
        </DropdownMenuItem>
      ))}
      <DropdownMenuSeparator />
      <DropdownMenuItem variant="destructive" onSelect={() => useUI.getState().askDelete(id)}>
        <Trash2 className="size-4" /> Delete…
      </DropdownMenuItem>
    </>
  );
}
