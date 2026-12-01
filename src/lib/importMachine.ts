import { SLOT_BY_ID } from "@/domain/categories";
import { nowIso, uid } from "@/domain/buildOps";
import { pickBest, type ImportItem, type MatchConfidence, type RawHardware } from "@/domain/hardware";
import type { BuildPart, ProductSummary } from "@/domain/types";
import { getBridge, getProduct, isTauri } from "./bridge";
import { partFromDetail } from "./parts";

export interface ImportMatch {
  item: ImportItem;
  product?: ProductSummary;
  confidence: MatchConfidence;
}

/** Ask the desktop side to read this computer's hardware. */
export async function detectHardware(): Promise<RawHardware> {
  if (!isTauri()) throw new Error("Scanning this computer works in the desktop app.");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<RawHardware>("hardware_detect");
}

async function matchOne(item: ImportItem): Promise<ImportMatch> {
  const bridge = await getBridge();
  let best: ReturnType<typeof pickBest> = null;
  for (const q of item.queries.slice(0, 2)) {
    try {
      const results = await bridge.search(q, SLOT_BY_ID[item.slot].categoryIds, 12);
      const hit = pickBest(q, results, item.brand);
      if (hit && (!best || hit.score > best.score)) best = hit;
      if (best?.confidence === "matched") break;
    } catch {
      // offline or search error: keep the detected name
    }
  }
  return best ? { item, product: best.product, confidence: best.confidence } : { item, confidence: "none" };
}

/** Match detected components to catalog products, a few at a time. */
export async function matchItems(items: ImportItem[], onProgress?: (done: number, total: number) => void): Promise<ImportMatch[]> {
  const out: ImportMatch[] = new Array(items.length);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await matchOne(items[i]);
      onProgress?.(++done, items.length);
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  return out;
}

/** Turn matches into owned build parts. Unmatched items keep their detected name and specs. */
export async function toParts(matches: ImportMatch[]): Promise<BuildPart[]> {
  return Promise.all(
    matches.map(async (m): Promise<BuildPart> => {
      if (m.product && m.confidence !== "none") {
        try {
          const detail = await getProduct(m.product.id);
          const part = partFromDetail(detail, m.item.slot, { addedBy: "user", quantity: m.item.quantity });
          return { ...part, owned: true, specs: { ...m.item.specs, ...part.specs }, detectedName: m.item.label };
        } catch {
          // fall through to a named part
        }
      }
      return {
        uid: uid("p_"),
        slot: m.item.slot,
        productId: 0,
        name: m.item.label,
        image: null,
        price: null,
        shopCount: 0,
        specs: m.item.specs,
        quantity: m.item.quantity,
        addedBy: "user",
        addedAt: nowIso(),
        owned: true,
        detectedName: m.item.label,
      };
    }),
  );
}
