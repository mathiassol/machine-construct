import { AlertTriangle, Check, HelpCircle, X } from "lucide-react";
import type { Build } from "@/domain/types";
import { cn } from "@/lib/utils";

type State = "ok" | "tight" | "bad" | "unknown";
const ICON = { ok: Check, tight: AlertTriangle, bad: X, unknown: HelpCircle };
const TONE = { ok: "text-fit", tight: "text-warn", bad: "text-bad", unknown: "text-muted-foreground" };
const BAR = { ok: "bg-fit", tight: "bg-warn", bad: "bg-bad", unknown: "bg-muted-foreground/40" };

function Row({ label, state, detail, used, max }: { label: string; state: State; detail: string; used?: number; max?: number }) {
  const Icon = ICON[state];
  return (
    <div className="grid grid-cols-[160px_1fr] items-center gap-4 border-b py-3 last:border-b-0">
      <div className="flex items-center gap-2 text-[13px]">
        <Icon className={cn("size-4 shrink-0", TONE[state])} />
        {label}
      </div>
      <div>
        {used !== undefined && max ? (
          <div className="mb-1.5 h-2 overflow-hidden rounded-full bg-raised">
            <div className={cn("h-full rounded-full", BAR[state])} style={{ width: `${Math.min(100, (used / max) * 100)}%` }} />
          </div>
        ) : null}
        <div className="text-[12.5px] text-muted-foreground">{detail}</div>
      </div>
    </div>
  );
}

const clearance = (used?: number, max?: number): State => (used === undefined || max === undefined ? "unknown" : used > max ? "bad" : max - used < 10 ? "tight" : "ok");
const count = (used: number, max?: number): State => (max === undefined ? "unknown" : used > max ? "bad" : "ok");

export function FitCheck({ build }: { build: Build }) {
  const get = (slot: string) => build.parts.find((p) => p.slot === slot);
  const cs = get("case")?.specs;
  const mb = get("motherboard")?.specs;
  const gpu = get("gpu")?.specs;
  const cooler = get("cooler")?.specs;
  const rams = build.parts.filter((p) => p.slot === "memory");
  const drives = build.parts.filter((p) => p.slot === "storage");
  const sticks = rams.reduce((a, r) => a + (r.specs.modules ?? 1) * r.quantity, 0);
  const m2 = drives.filter((d) => d.specs.driveForm === "m2").reduce((a, d) => a + d.quantity, 0);
  const sata = drives.filter((d) => d.specs.driveForm === "2.5" || d.specs.driveForm === "3.5").reduce((a, d) => a + d.quantity, 0);
  const big = drives.filter((d) => d.specs.driveForm === "3.5").reduce((a, d) => a + d.quantity, 0);

  const ffState: State = !mb?.formFactor || !cs?.supportedFormFactors ? "unknown" : cs.supportedFormFactors.includes(mb.formFactor) ? "ok" : "bad";

  return (
    <div>
      {gpu && <Row label="Graphics card length" state={clearance(gpu.lengthMm, cs?.maxGpuLengthMm)} used={gpu.lengthMm} max={cs?.maxGpuLengthMm} detail={gpu.lengthMm && cs?.maxGpuLengthMm ? `${gpu.lengthMm} mm card, ${cs.maxGpuLengthMm} mm clearance (${cs.maxGpuLengthMm - gpu.lengthMm} mm spare)` : "Length or case clearance not listed"} />}
      {cooler?.coolerType === "air" && <Row label="Cooler height" state={clearance(cooler.heightMm, cs?.maxCoolerHeightMm)} used={cooler.heightMm} max={cs?.maxCoolerHeightMm} detail={cooler.heightMm && cs?.maxCoolerHeightMm ? `${cooler.heightMm} mm cooler, ${cs.maxCoolerHeightMm} mm clearance` : "Height or case clearance not listed"} />}
      {cooler?.coolerType === "aio" && <Row label="Radiator" state="unknown" detail={`${cooler.radiatorMm ?? "?"} mm radiator. Check the case has a matching mount.`} />}
      {mb && <Row label="Motherboard size" state={ffState} detail={mb.formFactor ? `${mb.formFactor} board${cs?.supportedFormFactors ? `, case takes ${cs.supportedFormFactors.join(", ")}` : ""}` : "Form factor not listed"} />}
      {rams.length > 0 && <Row label="Memory slots" state={count(sticks, mb?.memorySlots)} used={sticks} max={mb?.memorySlots} detail={`${sticks} module${sticks === 1 ? "" : "s"}${mb?.memorySlots ? ` in ${mb.memorySlots} slots` : ""}`} />}
      {m2 > 0 && <Row label="M.2 slots" state={count(m2, mb?.m2Slots)} used={m2} max={mb?.m2Slots} detail={`${m2} drive${m2 === 1 ? "" : "s"}${mb?.m2Slots !== undefined ? ` in ${mb.m2Slots} slot${mb.m2Slots === 1 ? "" : "s"}` : ""}`} />}
      {sata > 0 && <Row label="SATA ports" state={count(sata, mb?.sataPorts)} used={sata} max={mb?.sataPorts} detail={`${sata} drive${sata === 1 ? "" : "s"}${mb?.sataPorts !== undefined ? ` on ${mb.sataPorts} ports` : ""}`} />}
      {big > 0 && <Row label='3.5" bays' state={count(big, cs?.bays35)} used={big} max={cs?.bays35} detail={`${big} drive${big === 1 ? "" : "s"}${cs?.bays35 !== undefined ? ` in ${cs.bays35} bays` : ""}`} />}
      {!gpu && !cooler && !mb && !rams.length && !drives.length && <p className="py-8 text-center text-[13px] text-muted-foreground">Add a case and parts to check physical fit.</p>}
    </div>
  );
}
