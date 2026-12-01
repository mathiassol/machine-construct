import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useBuilds } from "@/state/builds";
import { useChat } from "@/state/chat";
import { useUI } from "@/state/ui";

/** One confirmation for deleting a build, wherever it's started from. */
export function DeleteBuildDialog() {
  const id = useUI((s) => s.deleteId);
  const build = useBuilds((s) => (id ? s.builds[id] : undefined));
  const close = () => useUI.getState().askDelete(null);

  const confirm = async () => {
    if (!id || !build) return close();
    useChat.getState().stop(id); // don't let a running assistant write into a deleted build
    const name = build.name;
    close();
    try {
      await useBuilds.getState().remove(id);
      toast(`Deleted "${name}"`);
    } catch (e) {
      toast.error(`Couldn't delete: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <AlertDialog open={!!build} onOpenChange={(o) => !o && close()}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Delete “{build?.name}”?</AlertDialogTitle>
          <AlertDialogDescription>Its parts, targets, notes and assistant chat are removed from this computer. This can't be undone.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>Cancel</AlertDialogCancel>
          <AlertDialogAction onClick={confirm} className="bg-bad text-white hover:bg-bad/90">
            Delete build
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
