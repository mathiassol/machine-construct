import { RotateCcw } from "lucide-react";
import { BudgetBreakdown } from "@/components/visuals/views/BudgetBreakdown";
import { Input } from "@/components/ui/input";
import { DEFAULT_ALLOCATION, budgetSummary } from "@/domain/budget";
import { SLOT_BY_ID } from "@/domain/categories";
import type { Budget, Build, Slot } from "@/domain/types";
import { kr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useBuilds } from "@/state/builds";

const FLEX: { value: Budget["flexibility"]; label: string }[] = [
  { value: "strict", label: "Strict" },
  { value: "flexible", label: "Some room" },
  { value: "open", label: "Flexible" },
];

function MoneyInput({ value, onCommit, placeholder }: { value?: number; onCommit(v: number | undefined): void; placeholder?: string }) {
  return (
    <div className="relative">
      <Input
        key={value}
        inputMode="numeric"
        defaultValue={value ? value.toLocaleString("nb-NO").replace(/ /g, " ") : ""}
        placeholder={placeholder}
        onBlur={(e) => {
          const n = Number(e.target.value.replace(/\D/g, ""));
          onCommit(n > 0 ? n : undefined);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-9 pr-8 tabular-nums"
      />
      <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[12px] text-muted-foreground">kr</span>
    </div>
  );
}

export function BudgetView({ build }: { build: Build }) {
  const s = budgetSummary(build);
  const update = (fn: (b: Budget) => void) => useBuilds.getState().update(build.id, (d) => fn(d.budget));
  const alloc = build.budget.allocation ?? DEFAULT_ALLOCATION[build.kind];
  const allocSum = Object.values(alloc).reduce((a, b) => a + (b ?? 0), 0);

  return (
    <div className="mx-auto max-w-5xl space-y-8 px-6 py-6">
      <section className="grid grid-cols-[1fr_1fr_1.3fr] gap-4">
        <div>
          <label className="text-[12px] text-muted-foreground">Target</label>
          <MoneyInput value={build.budget.target} placeholder="No fixed budget" onCommit={(v) => update((b) => void (b.target = v ?? 0))} />
        </div>
        <div>
          <label className="text-[12px] text-muted-foreground">Hard limit</label>
          <MoneyInput value={build.budget.max} placeholder="None" onCommit={(v) => update((b) => void (b.max = v))} />
        </div>
        <div>
          <label className="text-[12px] text-muted-foreground">How firm</label>
          <div className="mt-0 flex h-9 rounded-md border p-0.5">
            {FLEX.map((f) => (
              <button key={f.value} onClick={() => update((b) => void (b.flexibility = f.value))} className={cn("flex-1 rounded text-[13px] text-muted-foreground", build.budget.flexibility === f.value && "bg-accent text-foreground")}>
                {f.label}
              </button>
            ))}
          </div>
        </div>
      </section>

      <section className="grid grid-cols-3 gap-3">
        {[
          { label: s.ownedValue ? "New parts" : "Spent", value: kr(s.total) },
          s.noBudget
            ? { label: "Budget", value: "None set", tone: "text-muted-foreground" }
            : { label: s.remaining >= 0 ? "Left to target" : "Over target", value: kr(Math.abs(s.remaining)), tone: s.remaining < 0 ? "text-bad" : "" },
          { label: "Parts", value: String(build.parts.reduce((a, p) => a + p.quantity, 0)) },
        ].map((c) => (
          <div key={c.label} className="rounded-lg bg-panel p-4">
            <div className="text-[12px] text-muted-foreground">{c.label}</div>
            <div className={cn("mt-1 text-xl font-semibold tabular-nums", c.tone)}>{c.value}</div>
          </div>
        ))}
      </section>

      <section>
        <h3 className="mb-3 text-[14px] font-medium">Planned vs actual</h3>
        <BudgetBreakdown build={build} />
      </section>

      <section>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-[14px] font-medium">Allocation</h3>
          {build.budget.allocation && (
            <button onClick={() => update((b) => void delete b.allocation)} className="flex items-center gap-1 text-[12px] text-muted-foreground hover:text-foreground">
              <RotateCcw className="size-3.5" /> Reset to recommended
            </button>
          )}
        </div>
        <p className="mb-3 text-[12px] text-muted-foreground">
          Share of the budget per part. The assistant uses this as a guide. {Math.round(allocSum * 100) !== 100 && <span className="text-warn">Adds up to {Math.round(allocSum * 100)}%.</span>}
        </p>
        <div className="grid grid-cols-3 gap-x-6 gap-y-2">
          {(Object.keys(alloc) as Slot[]).map((slot) => (
            <label key={slot} className="flex items-center justify-between gap-3 text-[13px]">
              <span className="text-muted-foreground">{SLOT_BY_ID[slot].label}</span>
              <span className="flex items-center gap-1">
                <input
                  key={`${slot}-${alloc[slot]}`}
                  inputMode="numeric"
                  defaultValue={Math.round((alloc[slot] ?? 0) * 100)}
                  onBlur={(e) => {
                    const v = Math.max(0, Math.min(100, Number(e.target.value) || 0)) / 100;
                    update((b) => void (b.allocation = { ...alloc, [slot]: v }));
                  }}
                  className="h-7 w-12 rounded border bg-background px-1.5 text-right tabular-nums outline-none focus:border-ring"
                />
                <span className="text-muted-foreground">%</span>
              </span>
            </label>
          ))}
        </div>
      </section>
    </div>
  );
}
