import { describe, expect, it } from "vitest";
import raw from "./fixtures/hw-windows.json";
import { cleanCpuName, pickBest, planImport, scoreMatch, type RawHardware } from "../hardware";

const plan = planImport(raw as RawHardware);
const item = (slot: string) => plan.items.filter((i) => i.slot === slot);

describe("planImport (real Windows detection)", () => {
  it("turns the CPU into a clean query with specs", () => {
    const [cpu] = item("cpu");
    expect(cpu.queries[0]).toBe("AMD Ryzen 9 9950X");
    expect(cpu.specs).toMatchObject({ cores: 16, threads: 32, socket: "AM5" });
  });

  it("uses a short brand for the motherboard", () => {
    expect(item("motherboard")[0].queries[0]).toBe("Gigabyte X870 AORUS ELITE WIFI7");
  });

  it("groups identical RAM sticks into one kit searched by part number", () => {
    const ram = item("memory");
    expect(ram).toHaveLength(1);
    expect(ram[0].queries[0]).toBe("CMK32GX5M2D6000Z38");
    expect(ram[0].specs).toMatchObject({ memoryType: "DDR5", capacityGB: 32, modules: 2, speedMTs: 6000 });
    expect(ram[0].detail).toBe("2×16 GB DDR5-6000");
  });

  it("keeps only the discrete GPU and names the card maker from the PCI subsystem", () => {
    const gpus = item("gpu");
    expect(gpus).toHaveLength(1);
    expect(gpus[0].queries[0]).toBe("Asus GeForce RTX 3070 Ti");
    expect(gpus[0].queries).toContain("GeForce RTX 3070 Ti");
  });

  it("maps drives to standard capacities and form", () => {
    const [ssd] = item("storage");
    expect(ssd.specs).toMatchObject({ capacityGB: 1000, nvme: true, driveForm: "m2" });
    expect(ssd.queries[0]).toBe("KINGSTON SA2000M81000G");
  });

  it("lists what can't be detected and suggests a kind", () => {
    expect(plan.missing).toEqual(expect.arrayContaining(["psu", "case", "cooler"]));
    expect(plan.suggestedKind).toBe("gaming");
    expect(plan.laptop).toBe(false);
    expect(plan.name).toMatch(/X870 AORUS ELITE WIFI7|This PC/);
  });

  it("falls back to total memory when modules can't be read", () => {
    const p = planImport({ platform: "linux", system: { totalMemBytes: 16_700_000_000 }, memory: { modules: [] } });
    const ram = p.items.filter((i) => i.slot === "memory");
    expect(ram[0].specs.capacityGB).toBe(16);
    expect(ram[0].queries).toEqual([]);
  });

  it("ignores virtual disks (VMs, WSL)", () => {
    const p = planImport({ platform: "linux", disks: [{ model: "Virtual Disk", bytes: 1099511627776, media: "HDD", bus: "" }, { model: "QEMU HARDDISK", bytes: 5e10 }] });
    expect(p.items.filter((i) => i.slot === "storage")).toHaveLength(0);
  });

  it("flags laptops", () => {
    expect(planImport({ platform: "windows", system: { chassis: "laptop" } }).laptop).toBe(true);
  });
});

describe("cleanCpuName", () => {
  it("strips marketing noise", () => {
    expect(cleanCpuName("Intel(R) Core(TM) i7-12700K CPU @ 3.60GHz")).toBe("Intel Core i7-12700K");
    expect(cleanCpuName("13th Gen Intel(R) Core(TM) i5-13600KF")).toBe("Intel Core i5-13600KF");
  });
});

describe("matching", () => {
  const p = (id: number, name: string) => ({ id, name, categoryId: "500", categoryPath: [], price: 1000, shopCount: 3, image: null });

  it("prefers the exact model over a near miss", () => {
    expect(scoreMatch("AMD Ryzen 9 9950X", "AMD Ryzen 9 9950X 4.3GHz Socket AM5 Box")).toBe(1);
    expect(scoreMatch("AMD Ryzen 9 9950X", "AMD Ryzen 9 9950X3D 4.3GHz Socket AM5 Box")).toBeLessThan(0.8);
    const best = pickBest("AMD Ryzen 9 9950X", [p(1, "AMD Ryzen 9 9950X3D 4.3GHz Socket AM5"), p(2, "AMD Ryzen 9 9950X 4.3GHz Socket AM5 Box")]);
    expect(best?.product.id).toBe(2);
    expect(best?.confidence).toBe("matched");
  });

  it("treats a part number inside the product name as a match", () => {
    expect(scoreMatch("KINGSTON SA2000M81000G", "Kingston A2000 M.2 NVMe 1TB (SA2000M8/1000G)")).toBe(1);
    expect(scoreMatch("CMK32GX5M2D6000Z38", "Corsair Vengeance DDR5 6000MHz 32GB (CMK32GX5M2D6000Z38)")).toBe(1);
  });

  it("downgrades a match from a different card maker to 'check'", () => {
    const hit = pickBest("GeForce RTX 3070 Ti", [p(5, "Palit GeForce RTX 3070 Ti GameRock 8GB")], "Asus");
    expect(hit?.confidence).toBe("check");
    expect(pickBest("Asus GeForce RTX 3070 Ti", [p(6, "Asus GeForce RTX 3070 Ti TUF Gaming 8GB")], "Asus")?.confidence).toBe("matched");
  });

  it("reports weak or no matches honestly", () => {
    expect(pickBest("GeForce RTX 3070 Ti", [p(3, "GeForce RTX 3060 12GB")])?.confidence ?? "none").not.toBe("matched");
    expect(pickBest("Mystery Board 9000", [])).toBeNull();
  });
});
