import { uid, nowIso } from "@/domain/buildOps";
import { normalizeSpecs } from "@/domain/specs";
import type { BuildPart, Offer, ProductDetail, Slot } from "@/domain/types";

export const inStock = (o: Offer) => o.stock === "in_stock";

/** Lowest in-stock offer, else lowest offer. */
export function bestOffer(offers: Offer[]): Offer | undefined {
  return offers.find(inStock) ?? offers[0];
}

/** The offer from a named shop (case-insensitive, exact name first, then partial match). */
export function offerFromShop(offers: Offer[], shop: string): Offer | undefined {
  const q = shop.trim().toLowerCase();
  if (!q) return undefined;
  const byName = offers.filter((o) => o.shop.toLowerCase() === q);
  const pool = byName.length ? byName : offers.filter((o) => o.shop.toLowerCase().includes(q));
  return pool.find(inStock) ?? pool[0];
}

/** Point a part at a specific offer (price, shop, link, stock). */
export function withOffer(part: BuildPart, offer: Offer, chosen: boolean): BuildPart {
  return { ...part, price: offer.price, bestShop: offer.shop, bestUrl: offer.url, inStock: inStock(offer), shopChosen: chosen || undefined };
}

export function partFromDetail(
  detail: ProductDetail,
  slot: Slot,
  opts: { addedBy: "user" | "assistant"; quantity?: number; reason?: string; offer?: Offer },
): BuildPart {
  const offer = opts.offer ?? bestOffer(detail.offers);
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
    inStock: opts.offer ? inStock(opts.offer) : detail.offers.length ? detail.offers.some(inStock) : null,
    shopChosen: opts.offer ? true : undefined,
    specs: normalizeSpecs(slot, detail.properties, detail.summary.name),
    quantity: Math.max(1, opts.quantity ?? 1),
    addedBy: opts.addedBy,
    reason: opts.reason,
    addedAt: nowIso(),
  };
}
