import { cn } from "@/lib/utils";

export function BarChartView({ bars, unit, note }: { bars: { label: string; value: number; highlight?: boolean }[]; unit?: string; note?: string }) {
  const max = Math.max(1, ...bars.map((b) => Math.abs(b.value)));
  const fmt = (v: number) => `${Number.isInteger(v) ? v : v.toFixed(1)}${unit ? ` ${unit}` : ""}`;
  return (
    <div className="space-y-2">
      {bars.map((b) => (
        <div key={b.label} className="grid grid-cols-[minmax(120px,220px)_1fr] items-center gap-3 text-[13px]" title={`${b.label}: ${fmt(b.value)}`}>
          <span className={cn("truncate", b.highlight ? "font-medium" : "text-muted-foreground")}>{b.label}</span>
          <div className="flex items-center gap-2">
            <div className={cn("h-3 rounded-r", b.highlight ? "bg-chart-1" : "bg-muted-foreground/35")} style={{ width: `${(Math.abs(b.value) / max) * 85}%` }} />
            <span className="whitespace-nowrap tabular-nums text-muted-foreground">{fmt(b.value)}</span>
          </div>
        </div>
      ))}
      {note && <p className="pt-2 text-[12px] text-muted-foreground">{note}</p>}
    </div>
  );
}
