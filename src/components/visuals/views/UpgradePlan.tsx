import { ArrowRight, Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PartThumb } from "@/components/workspace/PartsSheet";
import { SLOT_BY_ID } from "@/domain/categories";
import type { Build, ProductDetail, Slot } from "@/domain/types";
import { kr } from "@/lib/format";
import { cn } from "@/lib/utils";
import { choosePart } from "@/lib/visualActions";
import { useAsync } from "./common";
import { getProduct } from "@/lib/bridge";

interface Step {
  slot: Slot;
  title: string;
  current?: string;
  product_id?: number;
  cost?: number;
  impact: number;
  note?: string;
}

function Impact({ value }: { value: number }) {
  return (
    <div className="flex items-center gap-0.5" aria-label={`Impact ${value} of 5`} title={`Impact ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={cn("h-2.5 w-1.5 rounded-sm", i <= value ? "bg-chart-1" : "bg-raised")} />
      ))}
    </div>
  );
}

/** Ranked upgrades for an existing computer, best first. */
export function UpgradePlan({ build, steps }: { build: Build; steps: Step[] }) {
  const ids = steps.map((s) => s.product_id).filter((x): x is number => !!x);
  const { data } = useAsync(async () => {
    const out: Record<number, ProductDetail> = {};
    await Promise.all(ids.map(async (id) => (out[id] = await getProduct(id).catch(() => undefined as never))));
    return out;
  }, [ids.join(",")]);
  const [busy, setBusy] = useState<number | null>(null);
  const total = steps.reduce((a, s) => a + (s.cost ?? 0), 0);

  return (
    <div className="space-y-2">
      {steps.map((s, i) => {
        const owned = build.parts.find((p) => p.slot === s.slot && p.owned);
        const product = s.product_id ? data?.[s.product_id] : undefined;
        const inBuild = !!s.product_id && build.parts.some((p) => p.productId === s.product_id);
        return (
          <div key={`${s.slot}-${i}`} className="grid grid-cols-[28px_1fr_auto] items-start gap-3 rounded-lg border p-3">
            <div className="pt-0.5 text-center text-[15px] font-semibold tabular-nums text-muted-foreground">{i + 1}</div>
            <div className="min-w-0">
              <div className="flex items-center gap-3">
                <span className="text-[14px] font-medium">{s.title}</span>
                <span className="text-[12px] text-muted-foreground">{SLOT_BY_ID[s.slot].label}</span>
                <Impact value={s.impact} />
              </div>
              <div className="mt-1.5 flex items-center gap-2 text-[12.5px]">
                <span className="truncate text-muted-foreground" title={s.current ?? owned?.name}>
                  {s.current ?? owned?.name ?? "Nothing now"}
                </span>
                <ArrowRight className="size-3.5 shrink-0 text-muted-foreground" />
                {product ? (
                  <span className="flex min-w-0 items-center gap-2">
                    <PartThumb src={product.summary.image} className="size-7" />
                    <span className="truncate" title={product.summary.name}>
                      {product.summary.name}
                    </span>
                  </span>
                ) : (
                  <span className="text-muted-foreground">{s.product_id ? "Loading…" : "Your choice"}</span>
                )}
              </div>
              {s.note && (
                <p className="mt-1.5 text-[12.5px] text-muted-foreground" data-selectable>
                  {s.note}
                </p>
              )}
            </div>
            <div className="flex flex-col items-end gap-2">
              {s.cost != null && <div className="text-[14px] font-semibold tabular-nums">{kr(s.cost)}</div>}
              {s.product_id && (
                <Button
                  size="sm"
                  variant={inBuild ? "secondary" : "default"}
                  disabled={inBuild || busy !== null}
                  onClick={async () => {
                    setBusy(s.product_id!);
                    await choosePart(build.id, s.slot, s.product_id!);
                    setBusy(null);
                  }}
                >
                  {busy === s.product_id ? <Loader2 className="size-4 animate-spin" /> : inBuild ? (<><Check className="size-3.5" /> Added</>) : "Use this"}
                </Button>
              )}
            </div>
          </div>
        );
      })}
      {total > 0 && (
        <div className="flex justify-end gap-2 pt-1 text-[13px]">
          <span className="text-muted-foreground">All of it</span>
          <span className="font-semibold tabular-nums">{kr(total)}</span>
        </div>
      )}
    </div>
  );
}
