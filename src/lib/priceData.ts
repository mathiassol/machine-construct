import { analyzePrice, dailyLowest, type Annotation, type DailyPrice, type PriceAnalysis } from "@/domain/price";
import { getBridge, getEvents, type HistoryRange } from "./bridge";

export interface PriceData {
  series: DailyPrice[];
  analysis: PriceAnalysis;
}

const cache = new Map<string, Promise<DailyPrice[]>>();

export function loadSeries(productId: number, range: HistoryRange = "OneYear"): Promise<DailyPrice[]> {
  const key = `${productId}|${range}`;
  let p = cache.get(key);
  if (!p) {
    p = getBridge()
      .then((b) => b.history(productId, range))
      .then((pts) => dailyLowest(pts));
    p.catch(() => cache.delete(key));
    cache.set(key, p);
  }
  return p;
}

export async function loadPriceData(
  productId: number,
  range: HistoryRange = "TwoYear",
  annotations: Annotation[] = [],
): Promise<PriceData> {
  const [series, events] = await Promise.all([loadSeries(productId, range), getEvents().catch(() => [])]);
  return { series, analysis: analyzePrice(series, events, new Date(), annotations) };
}
