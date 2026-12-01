import type { NormalizedSpecs, Slot } from "@/domain/types";

const cap = (gb?: number) => (gb === undefined ? undefined : gb >= 1000 ? `${+(gb / 1000).toFixed(1)} TB` : `${gb} GB`);
const compactNum = (n: number) => (n >= 1e6 ? `${+(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `${Math.round(n / 1e3)}k` : String(n));

/** The handful of specs that matter most for a slot, as short chips. */
export function keySpecs(slot: Slot, s: NormalizedSpecs): string[] {
  const out: (string | number | undefined | false | null)[] = [];
  switch (slot) {
    case "cpu":
      out.push(s.socket, s.cores && `${s.cores}C${s.threads ? `/${s.threads}T` : ""}`, s.boostGHz && `${s.boostGHz} GHz`, s.tdpW && `${s.tdpW} W`, s.igpu === false && "No iGPU");
      break;
    case "motherboard":
      out.push(s.socket, s.chipset?.replace(/^(AMD|Intel)\s+/i, ""), s.formFactor, s.memoryType, s.wifi && "Wi-Fi", s.m2Slots !== undefined && `${s.m2Slots}× M.2`);
      break;
    case "memory":
      out.push(cap(s.capacityGB), s.modules && s.capacityGB && `${s.modules}×${Math.round(s.capacityGB / s.modules)} GB`, s.memoryType, s.speedMTs && `${s.speedMTs} MT/s`, s.casLatency && `CL${s.casLatency}`, s.ecc && "ECC");
      break;
    case "gpu":
      out.push(s.vramGB && `${s.vramGB} GB`, s.lengthMm && `${s.lengthMm} mm`, s.tdpW && `~${s.tdpW} W`);
      break;
    case "storage":
      out.push(
        cap(s.capacityGB),
        s.nvme ? `NVMe${s.pcieGen ? ` Gen${s.pcieGen}` : ""}` : s.driveForm === "3.5" ? '3.5" HDD' : s.driveForm === "2.5" ? '2.5" SATA' : undefined,
        s.randomReadIops && `${compactNum(s.randomReadIops)} IOPS`,
        s.readMBs && `${compactNum(s.readMBs)} MB/s`,
        s.rpm && `${s.rpm} rpm`,
        s.recording,
        s.dram && s.nvme && "DRAM cache",
      );
      break;
    case "cooler":
      out.push(s.coolerType === "aio" ? `AIO${s.radiatorMm ? ` ${s.radiatorMm} mm` : ""}` : s.coolerType === "air" ? "Air" : undefined, s.heightMm && `${s.heightMm} mm tall`);
      break;
    case "case":
      out.push(s.caseType, s.supportedFormFactors?.[0], s.maxGpuLengthMm && `GPU ≤ ${s.maxGpuLengthMm} mm`, s.maxCoolerHeightMm && `Cooler ≤ ${s.maxCoolerHeightMm} mm`);
      break;
    case "psu":
      out.push(s.wattage && `${s.wattage} W`, s.efficiency && `80+ ${s.efficiency}`, s.psuFormat, s.modular && "Modular");
      break;
    default:
      break;
  }
  return out.filter((x): x is string => typeof x === "string" && x.length > 0).slice(0, 5);
}
