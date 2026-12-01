import { describe, expect, it } from "vitest";
import { gpuPowerFromName, normalizeFormFactor, normalizeSocket, normalizeSpecs } from "../specs";
import { part, specsOf } from "./helpers";
import { slotForCategory } from "../categories";
import { estimatePower } from "../power";


describe("normalizeSocket", () => {
  it("handles vendor prefixes and bare numbers", () => {
    expect(normalizeSocket("AMD Sokkel AM5")).toBe("AM5");
    expect(normalizeSocket("Intel Sokkel 1851")).toBe("LGA1851");
    expect(normalizeSocket("1700")).toBe("LGA1700");
    expect(normalizeSocket("LGA 1700")).toBe("LGA1700");
    expect(normalizeSocket("AMD Sokkel SP3")).toBe("SP3");
  });
});

describe("normalizeFormFactor", () => {
  it("maps Norwegian/variant names", () => {
    expect(normalizeFormFactor("Utvidet ATX (E-ATX)")).toBe("E-ATX");
    expect(normalizeFormFactor("Micro-ATX")).toBe("mATX");
    expect(normalizeFormFactor("Mini-ITX")).toBe("ITX");
    expect(normalizeFormFactor("ATX")).toBe("ATX");
  });
});

describe("normalizeSpecs", () => {
  it("cpu", () => {
    const s = specsOf("cpu", "cpu");
    expect(s.socket).toBe("AM5");
    expect(s.tdpW).toBe(120);
    expect(s.memoryTypes).toEqual(["DDR5"]);
    expect(s.igpu).toBe(true);
    expect(s.cores).toBe(8);
    expect(s.boostGHz).toBeCloseTo(5.2);
    expect(specsOf("cpu", "cpu_intel").socket).toBe("LGA1851");
  });

  it("motherboard", () => {
    const s = specsOf("motherboard", "motherboard");
    expect(s.formFactor).toBe("ATX");
    expect(s.socket).toBe("AM5");
    expect(s.memoryType).toBe("DDR5");
    expect(s.memorySlots).toBe(4);
    expect(s.m2Slots).toBe(1);
    expect(s.sataPorts).toBe(4);
    expect(specsOf("motherboard", "motherboard_itx").formFactor).toBe("ITX");
  });

  it("memory", () => {
    const s = specsOf("memory", "memory");
    expect(s.speedMTs).toBe(6000);
    expect(s.capacityGB).toBe(32);
    expect(s.modules).toBe(2);
    expect(s.memoryType).toBe("DDR5");
    expect(s.casLatency).toBe(38);
    expect(specsOf("memory", "memory_ddr4").memoryType).toBe("DDR4");
  });

  it("gpu", () => {
    const s = specsOf("gpu", "gpu");
    expect(s.lengthMm).toBe(304);
    expect(s.vramGB).toBe(16);
    expect(s.tdpW).toBe(300);
    expect(s.recommendedPsuW).toBe(750);
  });

  it("case", () => {
    const s = specsOf("case", "case");
    expect(s.supportedFormFactors).toEqual(expect.arrayContaining(["E-ATX", "ATX", "mATX", "ITX"]));
    expect(s.maxGpuLengthMm).toBe(370);
    expect(s.maxCoolerHeightMm).toBe(170);
    expect(s.psuFormat).toBe("ATX");
  });

  it("coolers", () => {
    const air = specsOf("cooler", "cooler");
    expect(air.coolerType).toBe("air");
    expect(air.coolerSockets).toEqual(expect.arrayContaining(["LGA1700", "AM5"]));
    const aio = specsOf("cooler", "aio");
    expect(aio.coolerType).toBe("aio");
    expect(aio.radiatorMm).toBe(360);
    expect(aio.heightMm).toBeUndefined();
  });

  it("psu and storage", () => {
    expect(specsOf("psu", "psu").wattage).toBe(850);
    const ssd = specsOf("storage", "ssd");
    expect(ssd.nvme).toBe(true);
    expect(ssd.driveForm).toBe("m2");
    expect(ssd.capacityGB).toBe(2000);
    expect(ssd.randomReadIops).toBe(1400000);
    expect(ssd.pcieGen).toBe(4);
    const hdd = specsOf("storage", "hdd");
    expect(hdd.driveForm).toBe("3.5");
    expect(hdd.rpm).toBe(7200);
    expect(hdd.recording).toBe("CMR");
    expect(hdd.capacityGB).toBe(8000);
  });

  it("falls back to the product name when properties are missing", () => {
    const s = normalizeSpecs("cpu", [], "AMD Ryzen 5 7600X 4.7GHz Socket AM5 Box");
    expect(s.socket).toBe("AM5");
    const m = normalizeSpecs("memory", [], "Kingston FURY DDR5 6000MHz 64GB (2x32GB)");
    expect(m.memoryType).toBe("DDR5");
    expect(m.capacityGB).toBe(64);
    expect(m.modules).toBe(2);
  });
});

describe("gpuPowerFromName", () => {
  it("looks up known chips, most specific first", () => {
    expect(gpuPowerFromName("Asus GeForce RTX 5070 DUAL OC 12GB")).toBe(250);
    expect(gpuPowerFromName("Gigabyte GeForce RTX 5070 Ti WINDFORCE")).toBe(300);
    expect(gpuPowerFromName("Sapphire Radeon RX 9070 XT Pulse")).toBe(304);
    expect(gpuPowerFromName("Mystery card")).toBeUndefined();
  });
});

describe("slotForCategory", () => {
  it("maps category ids", () => {
    expect(slotForCategory("350")).toBe("gpu");
    expect(slotForCategory("1054")).toBe("cooler");
    expect(slotForCategory("358")).toBe("storage");
    expect(slotForCategory("999999")).toBeUndefined();
  });
});

describe("estimatePower", () => {
  it("sums a typical gaming build", () => {
    const { totalW, items } = estimatePower([part("cpu", "cpu"), part("gpu", "gpu"), part("memory", "memory")]);
    expect(totalW).toBeGreaterThan(450);
    expect(totalW).toBeLessThan(600);
    expect(items.find((i) => i.label.startsWith("GPU"))?.watts).toBe(300);
  });
});
