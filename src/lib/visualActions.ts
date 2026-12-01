import { nowIso, uid } from "@/domain/buildOps";
import type { VisualType } from "@/domain/types";
import { useBuilds } from "@/state/builds";
import { useUI } from "@/state/ui";
import { getBridge, getProduct } from "./bridge";
import { partFromDetail } from "./parts";
import type { Slot } from "@/domain/types";
import { toast } from "sonner";

/** Open a visual the user asked for (same storage as assistant visuals). */
export function openVisual(buildId: string, type: VisualType, title: string, data: unknown = {}) {
  const id = uid("v_");
  useBuilds.getState().update(buildId, (d) => {
    d.visuals.push({ id, type, title, data, createdAt: nowIso(), by: "user" });
    if (d.visuals.length > 40) d.visuals.splice(0, d.visuals.length - 40);
  });
  useUI.getState().showVisual(id);
}

/** User picks a product (from the picker or an options visual). */
export async function choosePart(buildId: string, slot: Slot, productId: number) {
  try {
    const d = await getProduct(productId);
    const part = partFromDetail(d, slot, { addedBy: "user" });
    useBuilds.getState().addPart(buildId, part);
    const placed = useBuilds.getState().builds[buildId]?.parts.find((p) => p.productId === productId && p.slot === slot);
    if (placed) useUI.getState().flash(placed.uid);
    return true;
  } catch (e) {
    toast.error(`Couldn't add that part: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}

export async function openInShop(url: string | null | undefined) {
  if (!url) return;
  await (await getBridge()).openExternal(url);
}
