import { estimatePower } from "@/domain/power";
import type { Build } from "@/domain/types";
import { cn } from "@/lib/utils";
import { SERIES } from "./common";

export function PowerBudget({ build }: { build: Build }) {
  const { totalW, items } = estimatePower(build.parts);
  const psu = build.parts.find((p) => p.slot === "psu")?.specs.wattage;
  const sorted = [...items].sort((a, b) => b.watts - a.watts);
  // At most 5 categorical hues: fold the rest into "Other".
  const top = sorted.slice(0, 4);
  const rest = sorted.slice(4).reduce((a, i) => a + i.watts, 0);
  const segs = rest ? [...top, { label: "Other", watts: rest }] : top;
  const scale = Math.max(totalW, psu ?? 0, 1) * 1.05;
  const headroom = psu ? Math.round(((psu - totalW) / psu) * 100) : null;

  if (!items.length) return <p className="py-8 text-center text-[13px] text-muted-foreground">Add parts to see the power estimate.</p>;

  return (
    <div className="space-y-5">
      <div className="flex items-end gap-8">
        <div>
          <div className="text-[12px] text-muted-foreground">Estimated peak draw</div>
          <div className="text-2xl font-semibold tabular-nums">{totalW} W</div>
        </div>
        {psu && (
          <div>
            <div className="text-[12px] text-muted-foreground">Power supply</div>
            <div className="text-2xl font-semibold tabular-nums">{psu} W</div>
          </div>
        )}
        {headroom !== null && (
          <div className={cn("ml-auto text-right text-[13px]", headroom < 0 ? "text-bad" : headroom < 20 ? "text-warn" : "text-fit")}>
            <div className="font-medium">{headroom < 0 ? "Not enough" : `${headroom}% headroom`}</div>
            <div className="text-[12px] text-muted-foreground">Aim for 25–40%</div>
          </div>
        )}
      </div>

      <div className="relative pt-5">
        <div className="flex h-7 gap-[2px] overflow-hidden rounded-md">
          {segs.map((s, i) => (
            <div key={s.label} className="h-full first:rounded-l-md last:rounded-r-md" style={{ width: `${(s.watts / scale) * 100}%`, background: SERIES[i] }} title={`${s.label}: ${s.watts} W`} />
          ))}
        </div>
        {psu && (
          <div className="absolute bottom-0 top-0 flex flex-col items-center" style={{ left: `${(psu / scale) * 100}%` }}>
            <span className="-translate-x-1/2 whitespace-nowrap text-[11px] text-muted-foreground">PSU {psu} W</span>
            <span className="-translate-x-1/2 w-px flex-1 bg-foreground" />
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-x-8 gap-y-1.5 text-[13px]">
        {segs.map((s, i) => (
          <div key={s.label} className="flex items-center gap-2">
            <span className="size-2.5 rounded-sm" style={{ background: SERIES[i] }} />
            <span className="flex-1 text-muted-foreground">{s.label}</span>
            <span className="tabular-nums">{s.watts} W</span>
          </div>
        ))}
      </div>
      <p className="text-[12px] text-muted-foreground">Estimate for short peaks under full load. Typical gaming draw is lower.</p>
    </div>
  );
}
