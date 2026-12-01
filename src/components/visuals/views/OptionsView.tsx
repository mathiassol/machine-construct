import { AlertTriangle, Check, Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PartThumb } from "@/components/workspace/PartsSheet";
import { checkCandidate } from "@/domain/compat";
import { normalizeSpecs } from "@/domain/specs";
import type { Build, Slot } from "@/domain/types";
import { kr } from "@/lib/format";
import { bestOffer } from "@/lib/parts";
import { keySpecs } from "@/lib/specChips";
import { cn } from "@/lib/utils";
import { choosePart } from "@/lib/visualActions";
import { ErrorBlock, LoadingBlock, useProducts } from "./common";

export function OptionsView({ build, slot, productIds, notes }: { build: Build; slot: Slot; productIds: number[]; notes?: Record<string, string> }) {
  const { data, loading, error } = useProducts(productIds);
  const [busy, setBusy] = useState<number | null>(null);
  if (loading) return <LoadingBlock className="h-56" />;
  if (error || !data) return <ErrorBlock message={error} />;

  return (
    <div className={cn("grid gap-3", data.length <= 2 ? "grid-cols-2" : "grid-cols-3")}>
      {data.map((d) => {
        const specs = normalizeSpecs(slot, d.properties, d.summary.name);
        const issues = checkCandidate(build, slot, specs, d.summary.name);
        const offer = bestOffer(d.offers);
        const inBuild = build.parts.some((p) => p.productId === d.summary.id);
        const note = notes?.[String(d.summary.id)];
        return (
          <div key={d.summary.id} className={cn("flex flex-col rounded-lg border p-4", inBuild && "border-foreground/40")}>
            <div className="flex items-start gap-3">
              <PartThumb src={d.summary.image} className="size-14" />
              <div className="min-w-0">
                <div className="line-clamp-2 text-[13.5px] font-medium" title={d.summary.name}>
                  {d.summary.name}
                </div>
                <div className="mt-1 text-[15px] font-semibold tabular-nums">{kr(offer?.price ?? d.summary.price)}</div>
                <div className="text-[12px] text-muted-foreground">{offer ? `${offer.shop}${offer.stock !== "in_stock" ? ", not in stock" : ""}` : ""}</div>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {keySpecs(slot, specs).map((c) => (
                <span key={c} className="rounded bg-raised px-1.5 py-px text-[11.5px] text-muted-foreground">
                  {c}
                </span>
              ))}
            </div>
            {note && (
              <p className="mt-3 text-[12.5px]" data-selectable>
                {note}
              </p>
            )}
            <div className="mt-auto pt-4">
              {issues.length > 0 && (
                <div className="mb-2 flex items-center gap-1 text-[12px] text-bad">
                  <AlertTriangle className="size-3.5" /> {issues[0].title}
                </div>
              )}
              <Button
                size="sm"
                className="w-full"
                variant={inBuild ? "secondary" : issues.length ? "outline" : "default"}
                disabled={inBuild || busy !== null}
                onClick={async () => {
                  setBusy(d.summary.id);
                  await choosePart(build.id, slot, d.summary.id);
                  setBusy(null);
                }}
              >
                {busy === d.summary.id ? <Loader2 className="size-4 animate-spin" /> : inBuild ? (<><Check className="size-3.5" /> In build</>) : "Use this"}
              </Button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
