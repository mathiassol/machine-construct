import type { HistoryPoint, SaleEvent } from "./types";

export interface DailyPrice {
  date: string; // YYYY-MM-DD (Norwegian local day)
  price: number;
}

export interface Annotation {
  date: string;
  label: string;
  expectedChangePct?: number;
}

export interface EventEffect {
  name: string;
  /** Raw average drop measured on this product (or the prior when unmeasured). */
  avgDropPct: number;
  /** Measured drop shrunk toward the prior by sample count; used for forecasts. */
  expectedDropPct: number;
  samples: number;
  nextStart?: string;
  nextEnd?: string;
}

export interface ForecastPoint {
  date: string;
  price: number;
  low: number;
  high: number;
}

export interface PriceAnalysis {
  current: number | null;
  allTimeLow: number | null;
  low30: number | null;
  low90: number | null;
  median90: number | null;
  volatility: number;
  trendPctPerMonth: number;
  eventEffects: EventEffect[];
  forecast: ForecastPoint[];
  annotations: Annotation[];
  verdict: "buy_now" | "wait" | "fair" | "unknown";
  waitFor?: { name: string; date: string; expectedPrice: number };
  confidence: number;
  summary: string;
}

const DAY = 86_400_000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const parseDay = (s: string) => new Date(`${s.slice(0, 10)}T00:00:00Z`);
const addDays = (s: string, n: number) => iso(new Date(parseDay(s).getTime() + n * DAY));
const diffDays = (a: string, b: string) => Math.round((parseDay(b).getTime() - parseDay(a).getTime()) / DAY);

/** Norwegian local calendar day for a timestamp (CET/CEST are UTC+1/+2). */
function localDay(ts: string): string {
  if (ts.length <= 10) return ts;
  return iso(new Date(new Date(ts).getTime() + 2 * 3600_000));
}

const median = (xs: number[]) => {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

/** Collapse price-change points into one lowest price per day, forward-filled to `today`. */
export function dailyLowest(points: HistoryPoint[], today: Date = new Date()): DailyPrice[] {
  if (!points.length) return [];
  const byDay = new Map<string, number>();
  const todayIso = iso(today);
  for (const p of points) {
    // Price changes are sometimes stamped at the next local midnight; that is today's price.
    const raw = localDay(p.date);
    const d = raw > todayIso ? todayIso : raw;
    byDay.set(d, Math.min(byDay.get(d) ?? Infinity, p.price));
  }
  const days = [...byDay.keys()].sort();
  const end = todayIso > days[days.length - 1] ? todayIso : days[days.length - 1];
  const out: DailyPrice[] = [];
  let last = byDay.get(days[0])!;
  for (let d = days[0]; d <= end; d = addDays(d, 1)) {
    if (byDay.has(d)) last = byDay.get(d)!;
    out.push({ date: d, price: last });
  }
  return out;
}

/** Norwegian retail sale events computed for a calendar year. */
export function saleCalendar(year: number): SaleEvent[] {
  const nov1 = new Date(Date.UTC(year, 10, 1));
  const firstThu = 1 + ((4 - nov1.getUTCDay() + 7) % 7);
  const blackFriday = iso(new Date(Date.UTC(year, 10, firstThu + 21 + 1)));
  const cyberMonday = addDays(blackFriday, 3);
  return [
    { name: "Singles Day", start: `${year}-11-11`, end: `${year}-11-11` },
    { name: "Black Week", start: addDays(blackFriday, -4), end: cyberMonday },
    { name: "Black Friday", start: blackFriday, end: blackFriday },
    { name: "Cyber Monday", start: cyberMonday, end: cyberMonday },
    { name: "Romjulsalg", start: `${year}-12-25`, end: `${year}-12-31` },
    { name: "Januarsalg", start: `${year}-01-01`, end: `${year}-01-14` },
  ];
}

const canonicalEvent = (name: string) => (/singles.?\s*day/i.test(name) ? "Singles Day" : name);

/** Feed events (canonicalised) plus the computed calendar for [fromYear, toYear], deduplicated by name and year. */
export function mergeEvents(feed: SaleEvent[], fromYear: number, toYear: number): SaleEvent[] {
  const out = new Map<string, SaleEvent>();
  for (const e of feed) {
    const name = canonicalEvent(e.name);
    out.set(`${name}|${e.start.slice(0, 4)}`, { ...e, name });
  }
  for (let y = fromYear; y <= toYear; y++) {
    for (const e of saleCalendar(y)) {
      const key = `${e.name}|${y}`;
      if (!out.has(key)) out.set(key, e);
    }
  }
  return [...out.values()].sort((a, b) => a.start.localeCompare(b.start));
}

/** Typical drops when this product has no history covering the event. */
const EVENT_PRIORS: Record<string, number> = {
  "Black Week": 8,
  "Black Friday": 8,
  "Cyber Monday": 6,
  "Singles Day": 4,
  Romjulsalg: 5,
  Januarsalg: 5,
};
const prior = (name: string) => EVENT_PRIORS[name] ?? 3;

function linearSlope(ys: number[]): number {
  const n = ys.length;
  if (n < 2) return 0;
  const mx = (n - 1) / 2;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let num = 0;
  let den = 0;
  ys.forEach((y, x) => {
    num += (x - mx) * (y - my);
    den += (x - mx) ** 2;
  });
  return den ? num / den : 0;
}

function eventEffects(series: DailyPrice[], events: SaleEvent[], today: string): EventEffect[] {
  const byName = new Map<string, SaleEvent[]>();
  for (const e of events) byName.set(e.name, [...(byName.get(e.name) ?? []), e]);
  const priceAt = new Map(series.map((p) => [p.date, p.price]));
  const out: EventEffect[] = [];
  for (const [name, occ] of byName) {
    const drops: number[] = [];
    for (const e of occ) {
      if (e.end >= today) continue;
      const before: number[] = [];
      for (let i = 1; i <= 14; i++) {
        const v = priceAt.get(addDays(e.start, -i));
        if (v !== undefined) before.push(v);
      }
      const during: number[] = [];
      for (let d = e.start; d <= addDays(e.end, 1); d = addDays(d, 1)) {
        const v = priceAt.get(d);
        if (v !== undefined) during.push(v);
      }
      if (before.length >= 5 && during.length) {
        const base = median(before);
        drops.push(Math.max(0, ((base - Math.min(...during)) / base) * 100));
      }
    }
    const future = occ.filter((e) => e.end >= today).sort((a, b) => a.start.localeCompare(b.start))[0];
    const lastPast = occ.filter((e) => e.end < today).sort((a, b) => b.start.localeCompare(a.start))[0];
    // No published future date: assume the same weekday one year after the last one.
    const nextStart = future?.start ?? (lastPast ? addDays(lastPast.start, 364) : undefined);
    const nextEnd = future?.end ?? (lastPast ? addDays(lastPast.end, 364) : undefined);
    const measured = drops.length ? drops.reduce((a, b) => a + b, 0) / drops.length : prior(name);
    out.push({
      name,
      samples: drops.length,
      avgDropPct: measured,
      expectedDropPct: (measured * drops.length + prior(name)) / (drops.length + 1),
      nextStart: nextStart && nextStart >= today ? nextStart : undefined,
      nextEnd: nextStart && nextStart >= today ? nextEnd : undefined,
    });
  }
  return out;
}

const fmt = (n: number) => `${Math.round(n).toLocaleString("nb-NO").replace(/ /g, " ")} kr`;

export function analyzePrice(
  series: DailyPrice[],
  events: SaleEvent[],
  todayDate: Date = new Date(),
  annotations: Annotation[] = [],
): PriceAnalysis {
  // Never forecast into days the history already covers.
  const lastDay = series.at(-1)?.date ?? "";
  const today = iso(todayDate) > lastDay ? iso(todayDate) : lastDay;
  const empty: PriceAnalysis = {
    current: series.at(-1)?.price ?? null,
    allTimeLow: series.length ? Math.min(...series.map((p) => p.price)) : null,
    low30: null,
    low90: null,
    median90: null,
    volatility: 0,
    trendPctPerMonth: 0,
    eventEffects: [],
    forecast: [],
    annotations,
    verdict: "unknown",
    confidence: 0,
    summary: "Not enough price history yet to say much.",
  };
  if (series.length < 5) return empty;

  const prices = series.map((p) => p.price);
  const current = prices[prices.length - 1];
  const lastN = (n: number) => prices.slice(-n);
  const low30 = Math.min(...lastN(30));
  const low90 = Math.min(...lastN(90));
  const median90 = median(lastN(90));
  const allTimeLow = Math.min(...prices);
  const recent = lastN(90);
  const mean = recent.reduce((a, b) => a + b, 0) / recent.length;
  const volatility = Math.sqrt(recent.reduce((a, b) => a + (b - mean) ** 2, 0) / recent.length) / mean;

  const slopePerDay = linearSlope(lastN(60).map(Math.log));
  const trendPctPerMonth = Math.max(-15, Math.min(15, (Math.exp(slopePerDay * 30) - 1) * 100));
  const firstYear = Number(series[0].date.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  const effects = eventEffects(series, mergeEvents(events, firstYear, thisYear + 1), today);

  // Forecast: damped trend × event dips × annotation steps, with a widening band.
  const forecast: ForecastPoint[] = [];
  const dailyTrend = Math.log(1 + trendPctPerMonth / 100) / 30;
  for (let t = 1; t <= 60; t++) {
    const date = addDays(today, t);
    let price = current * Math.exp(dailyTrend * Math.min(t, 30));
    for (const e of effects) {
      if (!e.nextStart || !e.nextEnd) continue;
      const weight = e.samples ? 1 : 0.5;
      const drop = (e.expectedDropPct / 100) * weight;
      if (date >= e.nextStart && date <= e.nextEnd) price *= 1 - drop;
      else if (date > e.nextEnd && diffDays(e.nextEnd, date) <= 4) price *= 1 - drop * (1 - diffDays(e.nextEnd, date) / 5);
    }
    for (const a of annotations) {
      if (a.expectedChangePct && date >= a.date) price *= 1 + a.expectedChangePct / 100;
    }
    const spread = (Math.max(volatility, 0.01) * Math.sqrt(t / 30) + 0.015) * price;
    forecast.push({ date, price: Math.round(price), low: Math.round(price - spread), high: Math.round(price + spread) });
  }

  // Verdict
  let verdict: PriceAnalysis["verdict"] = "fair";
  let waitFor: PriceAnalysis["waitFor"];
  const upcoming = effects
    .filter((e) => e.nextStart && diffDays(today, e.nextStart) <= 45)
    .map((e) => ({ e, expected: current * (1 - e.expectedDropPct / 100) }))
    .sort((a, b) => a.expected - b.expected);
  const measured = upcoming.find((u) => u.e.samples > 0 && u.e.expectedDropPct >= 4);
  const priorOnly = upcoming.find((u) => u.e.samples === 0 && u.e.expectedDropPct >= 6 && diffDays(today, u.e.nextStart!) <= 30);
  const nearLow = current <= low90 * 1.02;

  if (measured) {
    verdict = "wait";
    waitFor = { name: measured.e.name, date: measured.e.nextStart!, expectedPrice: Math.round(measured.expected) };
  } else if (nearLow) {
    verdict = "buy_now";
  } else if (priorOnly) {
    verdict = "wait";
    waitFor = { name: priorOnly.e.name, date: priorOnly.e.nextStart!, expectedPrice: Math.round(priorOnly.expected) };
  } else if (trendPctPerMonth < -3) {
    verdict = "wait";
    waitFor = { name: "Falling trend", date: forecast[29].date, expectedPrice: forecast[29].price };
  } else if (trendPctPerMonth > 2) {
    verdict = "buy_now";
  }

  const confidence = Math.max(
    0.1,
    Math.min(0.9, 0.3 + Math.min(series.length, 365) / 900 + (measured ? 0.15 : 0) - Math.min(volatility, 0.2)),
  );

  const aboveLow = ((current - low90) / low90) * 100;
  const parts = [
    `${fmt(current)} now${aboveLow < 0.5 ? ", the lowest in 90 days" : `, ${aboveLow.toFixed(0)}% above the 90-day low of ${fmt(low90)}`}.`,
  ];
  if (Math.abs(trendPctPerMonth) >= 1) parts.push(`Trending ${trendPctPerMonth > 0 ? "up" : "down"} ~${Math.abs(trendPctPerMonth).toFixed(0)}%/month.`);
  if (waitFor && waitFor.name !== "Falling trend") {
    parts.push(`${waitFor.name} starts in ${diffDays(today, waitFor.date)} days; expect around ${fmt(waitFor.expectedPrice)}.`);
  }

  return {
    current,
    allTimeLow,
    low30,
    low90,
    median90,
    volatility,
    trendPctPerMonth,
    eventEffects: effects,
    forecast,
    annotations,
    verdict,
    waitFor,
    confidence,
    summary: parts.join(" "),
  };
}
