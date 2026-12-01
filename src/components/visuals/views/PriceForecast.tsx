import { Clock, Minus, ShoppingCart } from "lucide-react";
import { useMemo } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Annotation } from "@/domain/price";
import { compactKr, kr, shortDate } from "@/lib/format";
import { loadPriceData } from "@/lib/priceData";
import { cn } from "@/lib/utils";
import { ErrorBlock, Legend, LoadingBlock, Stat, axisProps, useAsync } from "./common";

const VERDICT = {
  buy_now: { label: "Good time to buy", icon: ShoppingCart, cls: "text-fit" },
  wait: { label: "Worth waiting", icon: Clock, cls: "text-warn" },
  fair: { label: "Fair price", icon: Minus, cls: "text-muted-foreground" },
  unknown: { label: "Not enough history", icon: Minus, cls: "text-muted-foreground" },
} as const;

interface Row {
  date: string;
  price?: number;
  forecast?: number;
  band?: [number, number];
}

export function PriceForecast({ productId, annotations }: { productId: number; annotations?: { date: string; label: string; expected_change_pct?: number }[] }) {
  const ann: Annotation[] = useMemo(() => (annotations ?? []).map((a) => ({ date: a.date, label: a.label, expectedChangePct: a.expected_change_pct })), [annotations]);
  const { data, loading, error } = useAsync(() => loadPriceData(productId, "TwoYear", ann), [productId, JSON.stringify(ann)]);

  const rows = useMemo<Row[]>(() => {
    if (!data) return [];
    const hist = data.series.slice(-365).map((p) => ({ date: p.date, price: p.price }) as Row);
    const last = hist.at(-1);
    if (last) last.forecast = last.price;
    if (last) last.band = [last.price!, last.price!];
    return [...hist, ...data.analysis.forecast.map((f) => ({ date: f.date, forecast: f.price, band: [f.low, f.high] as [number, number] }))];
  }, [data]);

  if (loading) return <LoadingBlock className="h-80" />;
  if (error || !data) return <ErrorBlock message={error} />;
  const a = data.analysis;
  const v = VERDICT[a.verdict];
  const lastDate = rows.at(-1)?.date ?? "";
  const firstDate = rows[0]?.date ?? "";
  const upcoming = a.eventEffects.filter((e) => e.nextStart && e.nextStart <= lastDate);
  const today = data.series.at(-1)?.date;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end gap-x-8 gap-y-3">
        <Stat label="Now" value={kr(a.current)} />
        <Stat label="90-day low" value={kr(a.low90)} />
        <Stat label="Lowest ever" value={kr(a.allTimeLow)} />
        <Stat label="Trend" value={`${a.trendPctPerMonth > 0 ? "+" : ""}${a.trendPctPerMonth.toFixed(1)}%`} sub="per month" />
        <div className={cn("ml-auto flex items-center gap-2 rounded-md border px-3 py-2", v.cls)}>
          <v.icon className="size-4" />
          <div>
            <div className="text-[13px] font-medium">{v.label}</div>
            {a.waitFor && (
              <div className="text-[12px] text-muted-foreground">
                {a.waitFor.name}, {shortDate(a.waitFor.date)}: ~{kr(a.waitFor.expectedPrice)}
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 18, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" {...axisProps} minTickGap={48} tickFormatter={(d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "2-digit" })} />
            <YAxis {...axisProps} width={44} domain={["auto", "auto"]} tickFormatter={(n: number) => compactKr(n)} />
            {/* Markers carry only a number; names live in the list under the chart so they never collide. */}
            {upcoming.map((e, i) => (
              <ReferenceArea key={e.name} x1={e.nextStart! < firstDate ? firstDate : e.nextStart} x2={e.nextEnd! > lastDate ? lastDate : e.nextEnd} fill="var(--warn)" fillOpacity={0.1} stroke="none" label={{ value: String(i + 1), position: "insideTop", fill: "var(--muted-foreground)", fontSize: 11 }} />
            ))}
            {ann.map((x, i) => (
              <ReferenceLine key={x.date + x.label} x={x.date} stroke="var(--trace)" strokeDasharray="3 3" label={{ value: String(upcoming.length + i + 1), position: "insideTopRight", fill: "var(--trace)", fontSize: 11 }} />
            ))}
            {today && <ReferenceLine x={today} stroke="var(--muted-foreground)" strokeOpacity={0.4} />}
            <Area dataKey="band" stroke="none" fill="var(--chart-1)" fillOpacity={0.12} isAnimationActive={false} />
            <Line dataKey="price" stroke="var(--foreground)" strokeOpacity={0.85} strokeWidth={2} dot={false} type="stepAfter" isAnimationActive={false} />
            <Line dataKey="forecast" stroke="var(--chart-1)" strokeWidth={2} strokeDasharray="5 4" dot={false} type="monotone" />
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4 }}
              content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as Row;
                return (
                  <div className="rounded-md border bg-popover px-3 py-2 text-[12px] shadow-lg">
                    <div className="text-muted-foreground">{shortDate(String(label))}</div>
                    {r.price !== undefined && <div className="font-medium tabular-nums">{kr(r.price)}</div>}
                    {r.price === undefined && r.forecast !== undefined && (
                      <>
                        <div className="font-medium tabular-nums">~{kr(r.forecast)} forecast</div>
                        {r.band && (
                          <div className="text-muted-foreground tabular-nums">
                            likely {kr(r.band[0])} to {kr(r.band[1])}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              }}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <Legend
          items={[
            { label: "Lowest price", color: "var(--foreground)" },
            { label: "Forecast", color: "var(--chart-1)", dashed: true },
          ]}
        />
        <span className="text-[12px] text-muted-foreground">Confidence {Math.round(a.confidence * 100)}%. Shaded band is the likely range.</span>
      </div>
      {(upcoming.length > 0 || ann.length > 0) && (
        <ol className="grid grid-cols-2 gap-x-6 gap-y-1 text-[12.5px]">
          {upcoming.map((e, i) => (
            <li key={e.name} className="flex items-baseline gap-2">
              <span className="w-4 shrink-0 text-right tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="size-2 shrink-0 translate-y-[-1px] rounded-sm bg-warn/40" />
              <span>
                {e.name}, {shortDate(e.nextStart!)}
                <span className="text-muted-foreground"> · {e.samples ? `~${Math.round(e.expectedDropPct)}% expected` : `typically ~${Math.round(e.expectedDropPct)}%`}</span>
              </span>
            </li>
          ))}
          {ann.map((x, i) => (
            <li key={x.date + x.label} className="flex items-baseline gap-2">
              <span className="w-4 shrink-0 text-right tabular-nums text-trace">{upcoming.length + i + 1}</span>
              <span className="h-0.5 w-2 shrink-0 translate-y-[-3px] bg-trace" />
              <span>
                {x.label}, {shortDate(x.date)}
                {x.expectedChangePct !== undefined && <span className="text-muted-foreground"> · {x.expectedChangePct > 0 ? "+" : ""}{x.expectedChangePct}%</span>}
              </span>
            </li>
          ))}
        </ol>
      )}
      <p className="text-[13px] text-muted-foreground" data-selectable>
        {a.summary}
      </p>
    </div>
  );
}
