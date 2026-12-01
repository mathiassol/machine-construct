import { partTotal, spendOf } from "@/domain/budget";
import { SLOTS, SLOT_BY_ID } from "@/domain/categories";
import type { Build } from "@/domain/types";
import { kr } from "./format";

/** Plain markdown list of the build, for pasting into a chat, forum or notes. */
export function partsListMarkdown(build: Build): string {
  const order = (slot: string) => SLOTS.findIndex((s) => s.slot === slot);
  const parts = [...build.parts].sort((a, b) => order(a.slot) - order(b.slot));
  const lines = [`**${build.name}**`, ""];
  for (const p of parts) {
    const qty = p.quantity > 1 ? `${p.quantity}× ` : "";
    const price = p.owned ? "already owned" : p.price != null ? `${kr(partTotal(p))}${p.bestShop ? ` (${p.bestShop})` : ""}` : "no price";
    lines.push(`- ${SLOT_BY_ID[p.slot].label}: ${qty}${p.name} — ${price}`);
  }
  lines.push("", `New parts: ${kr(parts.reduce((a, p) => a + spendOf(p), 0))}`);
  return lines.join("\n");
}
