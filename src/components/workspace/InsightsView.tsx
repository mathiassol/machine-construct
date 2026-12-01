import { Sparkles } from "lucide-react";
import { VISUAL_META } from "@/components/visuals/registry";
import type { Build } from "@/domain/types";
import { relTime } from "@/lib/format";
import { openVisual } from "@/lib/visualActions";
import { useUI } from "@/state/ui";

export function InsightsView({ build }: { build: Build }) {
  const visuals = [...build.visuals].reverse();
  const quick = [
    { type: "budget_breakdown" as const, title: "Budget breakdown" },
    { type: "power_budget" as const, title: "Power budget" },
    { type: "fit_check" as const, title: "Physical fit" },
  ];

  return (
    <div className="mx-auto max-w-5xl px-6 py-6">
      <div className="flex flex-wrap gap-2">
        {quick.map((q) => {
          const Icon = VISUAL_META[q.type].icon;
          return (
            <button key={q.type} onClick={() => openVisual(build.id, q.type, q.title)} className="flex h-9 items-center gap-2 rounded-md border px-3 text-[13px] text-muted-foreground hover:border-foreground/30 hover:text-foreground">
              <Icon className="size-4" /> {q.title}
            </button>
          );
        })}
      </div>

      {visuals.length === 0 ? (
        <p className="mt-10 text-center text-[13px] text-muted-foreground">Comparisons, price forecasts and other visuals the assistant shows you are kept here.</p>
      ) : (
        <div className="mt-6 grid grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-3">
          {visuals.map((v) => {
            const meta = VISUAL_META[v.type];
            return (
              <button key={v.id} onClick={() => useUI.getState().showVisual(v.id)} className="flex flex-col gap-3 rounded-lg border bg-panel p-4 text-left transition-colors hover:border-foreground/20">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <meta.icon className="size-4" />
                  <span className="text-[12px]">{meta.label}</span>
                  {v.by === "assistant" && <Sparkles className="ml-auto size-3.5 text-trace" />}
                </div>
                <div className="line-clamp-2 text-[14px] font-medium">{v.title}</div>
                <div className="text-[12px] text-muted-foreground">{relTime(v.createdAt)}</div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
