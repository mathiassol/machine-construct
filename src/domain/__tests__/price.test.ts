import { describe, expect, it } from "vitest";
import { analyzePrice, dailyLowest, mergeEvents, saleCalendar } from "../price";
import { DEFAULT_ALLOCATION, budgetSummary } from "../budget";
import type { HistoryPoint, SaleEvent } from "../types";
import { part } from "./helpers";

const day = (d: Date, offset: number) => {
  const x = new Date(d);
  x.setUTCDate(x.getUTCDate() + offset);
  return x.toISOString().slice(0, 10);
};
const TODAY = new Date("2026-11-03T12:00:00Z");

/** Daily series of `days` points ending today, priced by fn(dayIndexFromStart). */
function series(days: number, fn: (i: number) => number) {
  return Array.from({ length: days }, (_, i) => ({ date: day(TODAY, i - days + 1), price: fn(i) }));
}

describe("dailyLowest", () => {
  it("keeps one point per day (lowest) and forward-fills to today", () => {
    const pts: HistoryPoint[] = [
      { date: "2026-10-30T23:00:00Z", price: 1000, shop: "A" },
      { date: "2026-10-31T10:00:00Z", price: 950, shop: "B" },
      { date: "2026-11-01T23:00:00Z", price: 990, shop: "A" },
    ];
    const s = dailyLowest(pts, TODAY);
    expect(s[0]).toEqual({ date: "2026-10-31", price: 950 });
    expect(s.at(-1)).toEqual({ date: "2026-11-03", price: 990 });
    expect(new Set(s.map((p) => p.date)).size).toBe(s.length);
  });
});

describe("future-dated points", () => {
  it("treats a point stamped after today as today's price, so history and forecast never share a date", () => {
    const pts: HistoryPoint[] = [
      { date: "2026-10-01T22:00:00Z", price: 1000, shop: "A" },
      { date: "2026-11-03T23:00:00Z", price: 900, shop: "B" }, // = 4 Nov local, after TODAY (3 Nov)
    ];
    const s = dailyLowest(pts, TODAY);
    expect(s.at(-1)).toEqual({ date: "2026-11-03", price: 900 });
    const a = analyzePrice(s, [], TODAY);
    expect(a.forecast[0].date > s.at(-1)!.date).toBe(true);
  });
});

describe("analyzePrice", () => {
  it("detects a falling trend", () => {
    const a = analyzePrice(series(120, (i) => 12000 - i * 15), [], TODAY);
    expect(a.trendPctPerMonth).toBeLessThan(0);
  });

  it("recommends waiting when a measured sale event is near", () => {
    const lastBW: SaleEvent = { name: "Black Week", start: day(TODAY, -345), end: day(TODAY, -338) };
    const nextBW: SaleEvent = { name: "Black Week", start: day(TODAY, 20), end: day(TODAY, 27) };
    const s = series(420, (i) => {
      const d = day(TODAY, i - 419);
      return d >= lastBW.start && d <= lastBW.end ? 8800 : 10000;
    });
    const a = analyzePrice(s, [lastBW, nextBW], TODAY);
    expect(a.verdict).toBe("wait");
    expect(a.waitFor?.name).toBe("Black Week");
    expect(a.waitFor?.expectedPrice).toBeLessThan(9500);
    const bw = a.eventEffects.find((e) => e.name === "Black Week");
    expect(bw?.samples).toBe(1);
    expect(bw?.avgDropPct).toBeCloseTo(12, 0);
    // One sample is shrunk toward the 8% Black Week prior: (12 + 8) / 2.
    expect(bw?.expectedDropPct).toBeCloseTo(10, 0);
  });

  it("says buy now for a flat series sitting at its low", () => {
    const a = analyzePrice(series(200, () => 5000), [], TODAY);
    expect(a.verdict).toBe("buy_now");
    expect(a.allTimeLow).toBe(5000);
  });

  it("returns unknown for too little history", () => {
    const a = analyzePrice(series(3, () => 5000), [], TODAY);
    expect(a.verdict).toBe("unknown");
    expect(a.forecast).toEqual([]);
  });

  it("produces a 60-day forecast whose band widens", () => {
    const a = analyzePrice(series(200, (i) => 5000 + 300 * Math.sin(i / 5)), [], TODAY);
    expect(a.forecast).toHaveLength(60);
    const w = (p: { low: number; high: number }) => p.high - p.low;
    expect(w(a.forecast[59])).toBeGreaterThan(w(a.forecast[0]));
  });

  it("applies assistant annotations to the forecast", () => {
    const base = analyzePrice(series(200, () => 5000), [], TODAY);
    const ann = analyzePrice(series(200, () => 5000), [], TODAY, [
      { date: day(TODAY, 10), label: "New generation launch", expectedChangePct: -10 },
    ]);
    expect(ann.forecast[30].price).toBeLessThan(base.forecast[30].price * 0.95);
    expect(ann.annotations).toHaveLength(1);
  });
});

describe("sale calendar", () => {
  it("computes Norwegian retail events for a year", () => {
    const cal = saleCalendar(2026);
    const get = (n: string) => cal.find((e) => e.name === n);
    expect(get("Black Friday")?.start).toBe("2026-11-27");
    expect(get("Cyber Monday")?.start).toBe("2026-11-30");
    expect(get("Black Week")).toEqual({ name: "Black Week", start: "2026-11-23", end: "2026-11-30" });
    expect(get("Romjulsalg")?.start).toBe("2026-12-25");
    expect(get("Singles Day")?.start).toBe("2026-11-11");
  });

  it("finds the next occurrence even when the feed is stale", () => {
    const stale: SaleEvent[] = [{ name: "Romjulsalg", start: "2024-12-25", end: "2024-12-31" }];
    const a = analyzePrice(series(200, () => 5000), stale, new Date("2026-12-01T12:00:00Z"));
    expect(a.eventEffects.find((e) => e.name === "Romjulsalg")?.nextStart).toBe("2026-12-25");
  });

  it("merges feed name variants", () => {
    const merged = mergeEvents([{ name: "Singles' Day", start: "2025-11-11", end: "2025-11-11" }], 2025, 2025);
    expect(merged.filter((e) => e.name === "Singles Day" && e.start === "2025-11-11")).toHaveLength(1);
  });
});

describe("budgetSummary for upgrades and open budgets", () => {
  it("counts only new parts as spend; owned parts are tracked separately", () => {
    const parts = [{ ...part("cpu", "cpu"), owned: true }, part("gpu", "gpu")];
    const b = budgetSummary({ kind: "gaming", parts, budget: { target: 5000, flexibility: "flexible" } });
    expect(b.total).toBe(1000);
    expect(b.ownedValue).toBe(1000);
    expect(b.perSlot.find((s) => s.slot === "cpu")?.actual).toBe(0);
  });

  it("treats a zero target as no fixed budget: nothing planned, nothing over", () => {
    const b = budgetSummary({ kind: "gaming", parts: [part("gpu", "gpu")], budget: { target: 0, flexibility: "open" } });
    expect(b.noBudget).toBe(true);
    expect(b.remaining).toBe(0);
    expect(b.overBy).toBe(0);
    expect(b.perSlot.every((s) => s.planned === 0)).toBe(true);
  });
});

describe("budgetSummary", () => {
  it("default allocations sum to 1 for every kind", () => {
    for (const alloc of Object.values(DEFAULT_ALLOCATION)) {
      const sum = Object.values(alloc).reduce((a, b) => a + (b ?? 0), 0);
      expect(sum).toBeCloseTo(1, 5);
    }
  });

  it("splits the target and reports totals", () => {
    const parts = [part("cpu", "cpu"), part("gpu", "gpu")]; // 1000 each in helper
    const b = budgetSummary({ kind: "gaming", parts, budget: { target: 20000, max: 21000, flexibility: "flexible" } });
    expect(b.total).toBe(2000);
    expect(b.remaining).toBe(18000);
    expect(b.overBy).toBe(0);
    expect(b.perSlot.reduce((a, s) => a + s.planned, 0)).toBeCloseTo(20000, 0);
    expect(b.perSlot.find((s) => s.slot === "gpu")?.actual).toBe(1000);
    const over = budgetSummary({ kind: "gaming", parts, budget: { target: 1500, max: 1800, flexibility: "strict" } });
    expect(over.overBy).toBe(200);
  });
});
