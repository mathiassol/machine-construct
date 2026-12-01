import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";

type Tone = "good" | "warn" | "bad" | "neutral";
const ICON = { good: CheckCircle2, warn: AlertTriangle, bad: XCircle } as const;
const TONE = { good: "text-fit", warn: "text-warn", bad: "text-bad", neutral: "" } as const;

export function InsightCards({ cards }: { cards: { title: string; value: string; detail?: string; tone?: Tone }[] }) {
  return (
    <div className={cn("grid gap-3", cards.length === 1 ? "grid-cols-1" : cards.length === 2 || cards.length === 4 ? "grid-cols-2" : "grid-cols-3")}>
      {cards.map((c) => {
        const tone = c.tone ?? "neutral";
        const Icon = tone !== "neutral" ? ICON[tone] : null;
        return (
          <div key={c.title} className="rounded-lg bg-raised/60 p-4">
            <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground">
              {Icon && <Icon className={cn("size-3.5", TONE[tone])} />}
              {c.title}
            </div>
            <div className="mt-1 text-xl font-semibold tabular-nums">{c.value}</div>
            {c.detail && (
              <div className="mt-1 text-[12.5px] text-muted-foreground" data-selectable>
                {c.detail}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
