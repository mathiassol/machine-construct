import { budgetSummary } from "@/domain/budget";
import { SLOT_BY_ID } from "@/domain/categories";
import type { Build } from "@/domain/types";
import { kr } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Planned vs actual per slot: the track is the plan, the fill is what's spent. */
export function BudgetBreakdown({ build }: { build: Build }) {
  const s = budgetSummary(build);
  const rows = s.perSlot.filter((r) => r.planned > 0 || r.actual > 0);
  const scale = Math.max(1, ...rows.map((r) => Math.max(r.planned, r.actual)));

  return (
    <div className="space-y-2.5">
      {rows.map((r) => {
        const over = r.actual > r.planned && r.planned > 0;
        return (
          <div key={r.slot} className="grid grid-cols-[110px_1fr_150px] items-center gap-3 text-[13px]" title={`${SLOT_BY_ID[r.slot].label}: ${kr(r.actual)} spent of ${kr(r.planned)} planned`}>
            <span className="text-muted-foreground">{SLOT_BY_ID[r.slot].label}</span>
            <div className="relative h-2.5">
              <div className="absolute inset-y-0 left-0 rounded-full bg-raised" style={{ width: `${(r.planned / scale) * 100}%` }} />
              <div className={cn("absolute inset-y-0 left-0 rounded-full", over ? "bg-warn" : "bg-chart-1")} style={{ width: `${(r.actual / scale) * 100}%` }} />
            </div>
            <span className="text-right tabular-nums">
              {r.actual ? kr(r.actual) : <span className="text-muted-foreground">–</span>}
              <span className="text-muted-foreground"> / {kr(r.planned)}</span>
            </span>
          </div>
        );
      })}
      <div className="grid grid-cols-[110px_1fr_150px] gap-3 border-t pt-2.5 text-[13px] font-medium">
        <span>Total</span>
        <span className={cn("text-[12px] font-normal", s.overBy > 0 ? "text-bad" : "text-muted-foreground")}>
          {s.overBy > 0 ? `${kr(s.overBy)} over the limit` : s.remaining >= 0 ? `${kr(s.remaining)} left` : `${kr(-s.remaining)} over target`}
        </span>
        <span className="text-right tabular-nums">
          {kr(s.total)} <span className="font-normal text-muted-foreground">/ {kr(s.target)}</span>
        </span>
      </div>
    </div>
  );
}
