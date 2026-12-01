import { Check } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { PartThumb } from "@/components/workspace/PartsSheet";
import { normalizeSpecs } from "@/domain/specs";
import type { Build, NormalizedSpecs, Slot } from "@/domain/types";
import { kr } from "@/lib/format";
import { bestOffer } from "@/lib/parts";
import { cn } from "@/lib/utils";
import { choosePart } from "@/lib/visualActions";
import { ErrorBlock, LoadingBlock, useProducts } from "./common";

type RowDef = [label: string, get: (s: NormalizedSpecs) => string | number | boolean | undefined, better?: "high" | "low"];

const ROWS: Partial<Record<Slot, RowDef[]>> & { default: RowDef[] } = {
  cpu: [["Socket", (s) => s.socket], ["Cores / threads", (s) => s.cores && `${s.cores} / ${s.threads ?? "?"}`], ["Boost", (s) => s.boostGHz && `${s.boostGHz} GHz`], ["Power (TDP)", (s) => s.tdpW && `${s.tdpW} W`], ["Integrated graphics", (s) => s.igpu]],
  motherboard: [["Socket", (s) => s.socket], ["Chipset", (s) => s.chipset], ["Form factor", (s) => s.formFactor], ["Memory", (s) => s.memoryType && `${s.memoryType}, ${s.memorySlots ?? "?"} slots`], ["M.2 slots", (s) => s.m2Slots, "high"], ["SATA ports", (s) => s.sataPorts, "high"], ["Wi-Fi", (s) => s.wifi]],
  memory: [["Capacity", (s) => s.capacityGB && `${s.capacityGB} GB`], ["Modules", (s) => s.modules], ["Type", (s) => s.memoryType], ["Speed", (s) => s.speedMTs && `${s.speedMTs} MT/s`], ["CAS latency", (s) => s.casLatency && `CL${s.casLatency}`], ["ECC", (s) => s.ecc]],
  gpu: [["VRAM", (s) => s.vramGB && `${s.vramGB} GB`], ["Length", (s) => s.lengthMm && `${s.lengthMm} mm`], ["Board power", (s) => s.tdpW && `~${s.tdpW} W`], ["Recommended PSU", (s) => s.recommendedPsuW && `${s.recommendedPsuW} W`]],
  storage: [["Capacity", (s) => s.capacityGB && (s.capacityGB >= 1000 ? `${s.capacityGB / 1000} TB` : `${s.capacityGB} GB`)], ["Interface", (s) => (s.nvme ? `NVMe Gen${s.pcieGen ?? "?"}` : s.driveForm)], ["Random read", (s) => s.randomReadIops && `${Math.round(s.randomReadIops / 1000)}k IOPS`], ["Sequential read", (s) => s.readMBs && `${s.readMBs} MB/s`], ["DRAM cache", (s) => s.dram], ["Flash", (s) => s.flashType], ["Endurance", (s) => s.tbw && `${s.tbw} TBW`], ["Speed", (s) => s.rpm && `${s.rpm} rpm`], ["Recording", (s) => s.recording]],
  cooler: [["Type", (s) => s.coolerType], ["Radiator", (s) => s.radiatorMm && `${s.radiatorMm} mm`], ["Height", (s) => s.heightMm && `${s.heightMm} mm`], ["Sockets", (s) => s.coolerSockets?.join(", ")]],
  case: [["Type", (s) => s.caseType], ["Boards", (s) => s.supportedFormFactors?.join(", ")], ["Max GPU length", (s) => s.maxGpuLengthMm && `${s.maxGpuLengthMm} mm`], ["Max cooler height", (s) => s.maxCoolerHeightMm && `${s.maxCoolerHeightMm} mm`], ['3.5" bays', (s) => s.bays35]],
  psu: [["Wattage", (s) => s.wattage && `${s.wattage} W`], ["Efficiency", (s) => s.efficiency], ["Format", (s) => s.psuFormat], ["Modular", (s) => s.modular]],
  default: [],
};

const show = (v: string | number | boolean | undefined) => (v === undefined || v === "" ? "–" : v === true ? "Yes" : v === false ? "No" : String(v));

export function ComparisonTable({ build, slot, productIds, verdicts }: { build: Build; slot: Slot; productIds: number[]; verdicts?: Record<string, string> }) {
  const { data, loading, error } = useProducts(productIds);
  const [busy, setBusy] = useState<number | null>(null);
  if (loading) return <LoadingBlock />;
  if (error || !data) return <ErrorBlock message={error} />;

  const items = data.map((d) => ({ d, specs: normalizeSpecs(slot, d.properties, d.summary.name), offer: bestOffer(d.offers) }));
  const rows = (ROWS[slot] ?? ROWS.default).filter(([, get]) => items.some((i) => get(i.specs) !== undefined));
  const prices = items.map((i) => i.offer?.price ?? i.d.summary.price ?? Infinity);
  const cheapest = Math.min(...prices);

  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0 text-[13px]">
        <thead>
          <tr>
            <th className="w-36" />
            {items.map(({ d }) => (
              <th key={d.summary.id} className="px-3 pb-3 text-left align-top font-normal">
                <PartThumb src={d.summary.image} className="size-14" />
                <div className="mt-2 line-clamp-2 text-[13px] font-medium" title={d.summary.name}>
                  {d.summary.name}
                </div>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <tr>
            <td className="border-t py-2 pr-3 text-muted-foreground">Price</td>
            {items.map(({ d, offer }, i) => (
              <td key={d.summary.id} className={cn("border-t px-3 py-2 tabular-nums", prices[i] === cheapest && "font-semibold")}>
                {kr(prices[i] === Infinity ? null : prices[i])}
                <div className="text-[12px] font-normal text-muted-foreground">{offer ? `${offer.shop}${offer.stock !== "in_stock" ? ", not in stock" : ""}` : "No offers"}</div>
              </td>
            ))}
          </tr>
          {rows.map(([label, get]) => (
            <tr key={label}>
              <td className="border-t py-2 pr-3 text-muted-foreground">{label}</td>
              {items.map(({ d, specs }) => (
                <td key={d.summary.id} className="border-t px-3 py-2 tabular-nums">
                  {show(get(specs))}
                </td>
              ))}
            </tr>
          ))}
          {verdicts && (
            <tr>
              <td className="border-t py-2 pr-3 text-muted-foreground">Verdict</td>
              {items.map(({ d }) => (
                <td key={d.summary.id} className="border-t px-3 py-2 text-[12.5px]" data-selectable>
                  {verdicts[String(d.summary.id)] ?? "–"}
                </td>
              ))}
            </tr>
          )}
          <tr>
            <td />
            {items.map(({ d }) => {
              const inBuild = build.parts.some((p) => p.productId === d.summary.id);
              return (
                <td key={d.summary.id} className="px-3 pt-3">
                  <Button size="sm" variant={inBuild ? "secondary" : "default"} disabled={inBuild || busy !== null} onClick={async () => { setBusy(d.summary.id); await choosePart(build.id, slot, d.summary.id); setBusy(null); }}>
                    {inBuild ? (
                      <>
                        <Check className="size-3.5" /> In build
                      </>
                    ) : (
                      "Use this"
                    )}
                  </Button>
                </td>
              );
            })}
          </tr>
        </tbody>
      </table>
    </div>
  );
}
