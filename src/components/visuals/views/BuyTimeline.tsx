import { Clock, Eye, ShoppingCart } from "lucide-react";
import { PartThumb } from "@/components/workspace/PartsSheet";
import type { Build } from "@/domain/types";
import { shortDate } from "@/lib/format";
import { cn } from "@/lib/utils";

const ACTION = {
  buy_now: { label: "Buy now", icon: ShoppingCart, cls: "text-fit" },
  wait: { label: "Wait", icon: Clock, cls: "text-warn" },
  watch: { label: "Watch", icon: Eye, cls: "text-muted-foreground" },
} as const;

export function BuyTimeline({ build, steps }: { build: Build; steps: { label: string; action: keyof typeof ACTION; date?: string; product_id?: number; note?: string }[] }) {
  return (
    <ol className="relative space-y-1">
      {steps.map((s, i) => {
        const a = ACTION[s.action];
        const part = s.product_id ? build.parts.find((p) => p.productId === s.product_id) : undefined;
        return (
          <li key={i} className="grid grid-cols-[88px_20px_1fr] gap-3">
            <div className="pt-0.5 text-right text-[12px] text-muted-foreground">{s.date ? (/^\d{4}-\d{2}-\d{2}/.test(s.date) ? shortDate(s.date) : s.date) : i === 0 ? "Now" : ""}</div>
            <div className="flex flex-col items-center">
              <span className={cn("mt-1 flex size-5 items-center justify-center rounded-full bg-raised", a.cls)}>
                <a.icon className="size-3" />
              </span>
              {i < steps.length - 1 && <span className="w-px flex-1 bg-border" />}
            </div>
            <div className="flex items-start gap-3 pb-4">
              {part && <PartThumb src={part.image} className="size-9" />}
              <div>
                <div className="text-[13.5px] font-medium">
                  <span className={cn("mr-1.5 text-[12px] font-normal", a.cls)}>{a.label}</span>
                  {s.label}
                </div>
                {s.note && (
                  <div className="text-[12.5px] text-muted-foreground" data-selectable>
                    {s.note}
                  </div>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
