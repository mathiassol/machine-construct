import { uid, nowIso } from "@/domain/buildOps";
import { normalizeSpecs } from "@/domain/specs";
import type { BuildPart, Offer, ProductDetail, Slot } from "@/domain/types";

export const inStock = (o: Offer) => o.stock === "in_stock";

/** Lowest in-stock offer, else lowest offer. */
export function bestOffer(offers: Offer[]): Offer | undefined {
  return offers.find(inStock) ?? offers[0];
}

export function partFromDetail(
  detail: ProductDetail,
  slot: Slot,
  opts: { addedBy: "user" | "assistant"; quantity?: number; reason?: string },
): BuildPart {
  const offer = bestOffer(detail.offers);
  return {
    uid: uid("p_"),
    slot,
    productId: detail.summary.id,
    name: detail.summary.name,
    image: detail.summary.image,
    price: offer?.price ?? detail.summary.price,
    shopCount: detail.offers.length || detail.summary.shopCount,
    bestShop: offer?.shop ?? null,
    bestUrl: offer?.url ?? null,
    inStock: detail.offers.length ? detail.offers.some(inStock) : null,
    specs: normalizeSpecs(slot, detail.properties, detail.summary.name),
    quantity: Math.max(1, opts.quantity ?? 1),
    addedBy: opts.addedBy,
    reason: opts.reason,
    addedAt: nowIso(),
  };
}
