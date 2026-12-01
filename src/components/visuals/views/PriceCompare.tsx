import { useMemo } from "react";
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { getProduct } from "@/lib/bridge";
import { compactKr, kr, shortDate } from "@/lib/format";
import { loadSeries } from "@/lib/priceData";
import { ErrorBlock, Legend, LoadingBlock, SERIES, axisProps, useAsync } from "./common";

export function PriceCompare({ productIds }: { productIds: number[] }) {
  const ids = productIds.slice(0, 5);
  const { data, loading, error } = useAsync(
    () => Promise.all(ids.map(async (id) => ({ id, name: (await getProduct(id)).summary.name, series: await loadSeries(id, "OneYear") }))),
    [ids.join(",")],
  );

  const rows = useMemo(() => {
    if (!data) return [];
    const byDate = new Map<string, Record<string, number | string>>();
    for (const s of data) for (const p of s.series.slice(-365)) {
      const r = byDate.get(p.date) ?? { date: p.date };
      r[`p${s.id}`] = p.price;
      byDate.set(p.date, r);
    }
    return [...byDate.values()].sort((a, b) => String(a.date).localeCompare(String(b.date)));
  }, [data]);

  if (loading) return <LoadingBlock className="h-80" />;
  if (error || !data) return <ErrorBlock message={error} />;

  return (
    <div className="space-y-4">
      <div className="h-72">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
            <CartesianGrid vertical={false} stroke="var(--border)" />
            <XAxis dataKey="date" {...axisProps} minTickGap={48} tickFormatter={(d: string) => new Date(d).toLocaleDateString("en-GB", { month: "short", year: "2-digit" })} />
            <YAxis {...axisProps} width={44} domain={["auto", "auto"]} tickFormatter={(n: number) => compactKr(n)} />
            {data.map((s, i) => (
              <Line key={s.id} dataKey={`p${s.id}`} name={s.name} stroke={SERIES[i]} strokeWidth={2} dot={false} type="stepAfter" connectNulls isAnimationActive={false} />
            ))}
            <Tooltip
              cursor={{ stroke: "var(--muted-foreground)", strokeOpacity: 0.4 }}
              content={({ active, payload, label }) =>
                active && payload?.length ? (
                  <div className="max-w-xs rounded-md border bg-popover px-3 py-2 text-[12px] shadow-lg">
                    <div className="mb-1 text-muted-foreground">{shortDate(String(label))}</div>
                    {payload.map((p) => (
                      <div key={String(p.dataKey)} className="flex items-center gap-2">
                        <span className="size-2 shrink-0 rounded-full" style={{ background: p.color }} />
                        <span className="min-w-0 flex-1 truncate">{p.name}</span>
                        <span className="tabular-nums">{kr(Number(p.value))}</span>
                      </div>
                    ))}
                  </div>
                ) : null
              }
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <Legend items={data.map((s, i) => ({ label: `${s.name}: ${kr(s.series.at(-1)?.price)}`, color: SERIES[i] }))} />
    </div>
  );
}
