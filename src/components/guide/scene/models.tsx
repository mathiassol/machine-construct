// Procedural part models in millimetres. Each model draws in its own local frame (see rig.ts for origins).
import { RoundedBox } from "@react-three/drei";
import { useFrame } from "@react-three/fiber";
import { createContext, useContext, useLayoutEffect, useMemo, useRef } from "react";
import { CanvasTexture, Color, DoubleSide, InstancedMesh, Matrix4, MeshStandardMaterial, SRGBColorSpace, type Group } from "three";
import type { BoardLayout, ResolvedLook, Rig, RigItem } from "@/domain/rig";
import { mountMatrix } from "./poses";

/** Shared animated values: power 0..1 drives fan spin and lighting. */
export const PowerCtx = createContext<{ current: number }>({ current: 0 });

type V3 = [number, number, number];
const FINISH: Record<ResolvedLook["finish"], [number, number]> = { matte: [0.8, 0.05], satin: [0.48, 0.3], metal: [0.3, 0.85], glossy: [0.16, 0.1] };
const cache = new Map<string, MeshStandardMaterial>();
export function material(color: string, finish: ResolvedLook["finish"] = "satin"): MeshStandardMaterial {
  const key = `${color}|${finish}`;
  let m = cache.get(key);
  if (!m) {
    const [roughness, metalness] = FINISH[finish];
    m = new MeshStandardMaterial({ color, roughness, metalness });
    cache.set(key, m);
  }
  return m;
}

const BLACK = "#121317";
const SILVER = "#b9bdc3";
const COPPER = "#b87333";

export function B({ size, pos = [0, 0, 0], color, finish = "satin", rot, shadow = true }: { size: V3; pos?: V3; color: string; finish?: ResolvedLook["finish"]; rot?: V3; shadow?: boolean }) {
  return (
    <mesh position={pos} rotation={rot} material={material(color, finish)} castShadow={shadow} receiveShadow>
      <boxGeometry args={size} />
    </mesh>
  );
}

function RB({ size, pos = [0, 0, 0], color, finish = "satin", radius = 3 }: { size: V3; pos?: V3; color: string; finish?: ResolvedLook["finish"]; radius?: number }) {
  return <RoundedBox args={size} radius={Math.min(radius, ...size.map((s) => s / 2.2))} smoothness={3} position={pos} material={material(color, finish)} castShadow receiveShadow />;
}

function Cyl({ r, h, pos = [0, 0, 0], rot, color, finish = "satin", seg = 24 }: { r: number; h: number; pos?: V3; rot?: V3; color: string; finish?: ResolvedLook["finish"]; seg?: number }) {
  return (
    <mesh position={pos} rotation={rot} material={material(color, finish)} castShadow receiveShadow>
      <cylinderGeometry args={[r, r, h, seg]} />
    </mesh>
  );
}

/** Emissive element that lights up with power. */
export function Glow({ size, pos, color, rot, base = 0.08, peak = 2.4, shape = "box" }: { size: V3; pos: V3; color: string; rot?: V3; base?: number; peak?: number; shape?: "box" | "ring" }) {
  const power = useContext(PowerCtx);
  const mat = useMemo(() => new MeshStandardMaterial({ color: "#111", emissive: new Color(color), emissiveIntensity: base, roughness: 0.4 }), [color, base]);
  useFrame(() => {
    mat.emissiveIntensity = base + power.current * peak;
  });
  return (
    <mesh position={pos} rotation={rot} material={mat}>
      {shape === "ring" ? <torusGeometry args={[size[0], size[1], 8, 48]} /> : <boxGeometry args={size} />}
    </mesh>
  );
}

/** Axial fan, axis along local x. */
export function Fan({ size = 120, depth = 25, look, pos = [0, 0, 0], rot, ring = true }: { size?: number; depth?: number; look: ResolvedLook; pos?: V3; rot?: V3; ring?: boolean }) {
  const power = useContext(PowerCtx);
  const rotor = useRef<Group>(null);
  const speed = useRef(0);
  useFrame((_, dt) => {
    speed.current += (power.current * 22 - speed.current) * Math.min(1, dt * 1.5);
    if (rotor.current) rotor.current.rotation.x += speed.current * dt;
  });
  const half = size / 2;
  const bar = 6;
  const frame = look.accent;
  const blades = 7;
  return (
    <group position={pos} rotation={rot}>
      <B size={[depth, bar, size]} pos={[0, half - bar / 2, 0]} color={frame} />
      <B size={[depth, bar, size]} pos={[0, -half + bar / 2, 0]} color={frame} />
      <B size={[depth, size, bar]} pos={[0, 0, half - bar / 2]} color={frame} />
      <B size={[depth, size, bar]} pos={[0, 0, -half + bar / 2]} color={frame} />
      <mesh rotation={[0, 0, Math.PI / 2]} material={material(frame)}>
        <cylinderGeometry args={[half - 3, half - 3, depth - 2, 40, 1, true]} />
      </mesh>
      <group ref={rotor}>
        <Cyl r={size * 0.16} h={depth - 4} rot={[0, 0, Math.PI / 2]} color={look.color} />
        {Array.from({ length: blades }, (_, i) => (
          <group key={i} rotation={[(i / blades) * Math.PI * 2, 0, 0]}>
            <B size={[2.2, size * 0.3, size * 0.14]} pos={[0, size * 0.3, 0]} rot={[0.5, 0, 0]} color={look.color} shadow={false} />
          </group>
        ))}
      </group>
      {ring && look.rgb && <Glow shape="ring" size={[half - 4, 1.6, 0]} pos={[depth / 2 + 0.6, 0, 0]} rot={[0, Math.PI / 2, 0]} color={look.rgb} />}
    </group>
  );
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/* ---------------------------------------------------------------- case */

const meshTexture = (() => {
  let t: CanvasTexture | null = null;
  return () =>
    (t ??= canvasTexture(128, 128, (g) => {
      g.fillStyle = "#fff";
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = "#000";
      for (let y = 0; y < 128; y += 8) for (let x = (y / 8) % 2 ? 4 : 0; x < 128; x += 8) g.fillRect(x + 2, y + 2, 4, 4);
    }));
})();

export function CaseModel({ it, rig }: { it: RigItem; rig: Rig }) {
  const { d, h, w, mainD, trayZ, shroud, floor, cages, layout } = rig.case;
  const { color, accent, finish, panel } = it.look;
  const board = rig.board;
  const power = useContext(PowerCtx);
  const front = useMemo(() => {
    const m = new MeshStandardMaterial({ color: accent, roughness: 0.9, metalness: 0.1, alphaMap: meshTexture(), transparent: true, alphaTest: 0.3, side: DoubleSide });
    m.alphaMap!.wrapS = m.alphaMap!.wrapT = 1000;
    m.alphaMap!.repeat.set(w / 30, h / 30);
    return m;
  }, [accent, w, h]);
  const tray = useMemo(() => new MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.2, transparent: true, opacity: 0.4, depthWrite: false }), [color]);
  const led = useMemo(() => new MeshStandardMaterial({ color: "#222", emissive: new Color("#e8f1ff"), emissiveIntensity: 0 }), []);
  useFrame(() => {
    led.emissiveIntensity = power.current * 3;
  });
  // I/O opening and slot covers follow the motherboard, however it is mounted.
  const boardMatrix = useMemo(() => mountMatrix(rig.boardMount), [rig.boardMount]);
  const covers = board.ff === "ITX" ? 2 : board.ff === "mATX" ? 4 : 7;
  const t = 3;
  const topLid = layout.access === "top";
  const vertical = layout.board === "vertical";
  const frontCage = cages.find((c) => c.pos[0] < mainD && c.pos[1] < (shroud || 1) + 10);
  const shroudEnd = frontCage ? frontCage.pos[0] - 4 : mainD - 6;
  const innerW = w - trayZ;
  return (
    <group>
      <B size={[d, t, w]} pos={[d / 2, t / 2, w / 2]} color={color} finish={finish} />
      {!topLid && <B size={[d, t, w]} pos={[d / 2, h - t / 2, w / 2]} color={color} finish={finish} />}
      {topLid && <B size={[d, h, t]} pos={[d / 2, h / 2, w - t / 2]} color={color} finish={finish} />}
      <B size={[d, h, t]} pos={[d / 2, h / 2, t / 2]} color={color} finish={finish} />
      <B size={[t, h, w]} pos={[t / 2, h / 2, w / 2]} color={color} finish={finish} />
      <group matrix={boardMatrix} matrixAutoUpdate={false}>
        <B size={[1, 160, 46]} pos={[-18.5, -84, 23]} color="#0c0d10" shadow={false} />
        {Array.from({ length: covers }, (_, i) => (
          <B key={i} size={[1.2, 16, 118]} pos={[-17.4, -(board.pcie[0] + 6 + i * 20.32), 70]} color={accent} finish="metal" shadow={false} />
        ))}
      </group>
      {/* front */}
      {panel === "glass" ? (
        <mesh position={[d - 2, h / 2, w / 2]} castShadow>
          <boxGeometry args={[4, h - 8, w - 8]} />
          <meshStandardMaterial color="#9fb3c8" transparent opacity={0.22} roughness={0.05} metalness={0.2} />
        </mesh>
      ) : (
        <mesh position={[d - 2, h / 2, w / 2]} material={front}>
          <boxGeometry args={[4, h - 8, w - 8]} />
        </mesh>
      )}
      <B size={[6, h, 8]} pos={[d - 3, h / 2, 4]} color={color} finish={finish} />
      <B size={[6, h, 8]} pos={[d - 3, h / 2, w - 4]} color={color} finish={finish} />
      {/* motherboard tray in front of a rear chamber (see-through so the chamber stays visible) */}
      {trayZ > 0 && (
        <mesh position={[mainD / 2, h / 2, trayZ]} material={tray}>
          <boxGeometry args={[mainD - 2 * t, h - 2 * t, 2]} />
        </mesh>
      )}
      {/* divider to a side chamber */}
      {mainD < d - 10 && (
        <group>
          <B size={[2, h - 2 * t, innerW - t]} pos={[mainD, h / 2, trayZ + (innerW - t) / 2]} color={color} finish={finish} />
          <B size={[2.4, 70, 40]} pos={[mainD, h * 0.55, trayZ + 30]} color="#08090b" shadow={false} />
        </group>
      )}
      {/* PSU shroud (towers) or the shelf a lying motherboard sits on */}
      {shroud > 0 && (
        <>
          <B size={[shroudEnd - 6, t, innerW - t]} pos={[(shroudEnd + 6) / 2, shroud, trayZ + (innerW - t) / 2 + t / 2]} color={color} finish={finish} />
          <B size={[Math.max(10, shroudEnd * 0.5), shroud, t]} pos={[shroudEnd * 0.75, shroud / 2, w - 6]} color={color} finish={finish} />
        </>
      )}
      {floor > 0 && <B size={[mainD - 12, t, innerW - 8]} pos={[mainD / 2, floor, trayZ + innerW / 2]} color={color} finish={finish} />}
      {cages.map((c, i) => (
        <DriveCage key={i} cage={c} color={accent} />
      ))}
      {/* cable grommets on an upright motherboard tray */}
      {vertical && (
        <>
          <B size={[14, 120, 1]} pos={[rig.boardMount.pos[0] + board.w + 14, rig.boardMount.pos[1] - board.h / 2, trayZ + t + 0.6]} color="#08090b" shadow={false} />
          <B size={[120, 12, 1]} pos={[rig.boardMount.pos[0] + 60, rig.boardMount.pos[1] + 14, trayZ + t + 0.6]} color="#08090b" shadow={false} />
        </>
      )}
      {[
        [30, 30],
        [d - 30, 30],
        [30, w - 30],
        [d - 30, w - 30],
      ].map(([x, z], i) => (
        <Cyl key={i} r={12} h={10} pos={[x, -5, z]} color={BLACK} />
      ))}
      <Cyl r={7} h={3} pos={[d - 40, h + 1, w / 2]} color={SILVER} finish="metal" />
      <mesh position={[d - 22, h + 0.8, w / 2]} material={led}>
        <boxGeometry args={[8, 1.2, 2]} />
      </mesh>
    </group>
  );
}

function DriveCage({ cage, color }: { cage: Rig["case"]["cages"][number]; color: string }) {
  const [x, y, z] = cage.pos;
  const [sx, sy, sz] = cage.size;
  const back = cage.backX;
  return (
    <group>
      {cage.standing ? (
        // Drives standing side by side: guide rails above and below each slot.
        Array.from({ length: cage.bays + 1 }, (_, i) => (
          <group key={i}>
            <B size={[sx, 3, 2]} pos={[x + sx / 2, y + 1.5, z + i * cage.pitch]} color={color} finish="metal" shadow={false} />
            <B size={[sx, 3, 2]} pos={[x + sx / 2, y + sy - 1.5, z + i * cage.pitch]} color={color} finish="metal" shadow={false} />
          </group>
        ))
      ) : (
        <>
          <B size={[sx, sy, 2]} pos={[x + sx / 2, y + sy / 2, z]} color={color} finish="metal" />
          {Array.from({ length: cage.bays + 1 }, (_, i) => (
            <group key={i}>
              <B size={[sx, 2, 6]} pos={[x + sx / 2, y + i * cage.pitch + 1, z + 3]} color={color} finish="metal" shadow={false} />
              <B size={[sx, 2, 6]} pos={[x + sx / 2, y + i * cage.pitch + 1, z + sz - 3]} color={color} finish="metal" shadow={false} />
            </group>
          ))}
        </>
      )}
      {back !== undefined && (
        <group>
          <B size={[2, sy, sz]} pos={[back, y + sy / 2, z + sz / 2]} color="#1f4d33" />
          {Array.from({ length: cage.bays }, (_, i) =>
            cage.standing ? (
              <B key={i} size={[4, 26, 10]} pos={[back + (back > x ? -2 : 2), y + 55, z + i * cage.pitch + cage.pitch / 2]} color="#101114" shadow={false} />
            ) : (
              <B key={i} size={[4, 10, 26]} pos={[back + (back > x ? -2 : 2), y + i * cage.pitch + cage.pitch / 2, z + sz / 2]} color="#101114" shadow={false} />
            ),
          )}
        </group>
      )}
    </group>
  );
}

export function PanelModel({ it }: { it: RigItem }) {
  const [d, h] = it.size;
  const { panel, color } = it.look;
  const perforated = useMemo(() => {
    if (panel !== "mesh") return null;
    const tex = meshTexture().clone();
    tex.wrapS = tex.wrapT = 1000;
    tex.repeat.set(d / 30, h / 30);
    tex.needsUpdate = true;
    return new MeshStandardMaterial({ color, roughness: 0.85, metalness: 0.15, alphaMap: tex, transparent: true, alphaTest: 0.3, side: DoubleSide });
  }, [panel, color, d, h]);
  return (
    <group>
      {perforated ? (
        <mesh position={[d / 2, h / 2, 1.5]} material={perforated}>
          <boxGeometry args={[d - 4, h - 4, 2]} />
        </mesh>
      ) : panel === "glass" ? (
        <mesh position={[d / 2, h / 2, 2]}>
          <boxGeometry args={[d - 4, h - 4, 4]} />
          <meshStandardMaterial color="#9fb3c8" transparent opacity={0.16} roughness={0.04} metalness={0.25} depthWrite={false} />
        </mesh>
      ) : (
        <B size={[d - 4, h - 4, 3]} pos={[d / 2, h / 2, 1.5]} color={color} />
      )}
      <B size={[d, 10, 5]} pos={[d / 2, 5, 2]} color={BLACK} />
      <B size={[d, 10, 5]} pos={[d / 2, h - 5, 2]} color={BLACK} />
    </group>
  );
}

/* ---------------------------------------------------------------- board + chips */

export function BoardModel({ it, layout }: { it: RigItem; layout: BoardLayout }) {
  const { w, h, socket, dimm, pcie, m2, atx24 } = layout;
  const { color, accent, rgb } = it.look;
  const s = socket.size;
  return (
    <group>
      <B size={[w, h, 1.6]} pos={[w / 2, -h / 2, -0.8]} color={color} finish="satin" />
      <RB size={[46, 166, 38]} pos={[23, -84, 19]} color={accent} finish="metal" radius={4} />
      {rgb && <Glow size={[2, 150, 3]} pos={[46.5, -84, 30]} color={rgb} />}
      <RB size={[socket.u + s / 2 - 40, 26, 30]} pos={[(socket.u + s / 2 + 52) / 2, -18, 15]} color={accent} finish="metal" />
      <RB size={[26, socket.v + s / 2 - 34, 30]} pos={[socket.u - s / 2 - 16, -(socket.v + s / 2 + 34) / 2, 15]} color={accent} finish="metal" />
      <B size={[s, s, 5]} pos={[socket.u, -socket.v, 2.5]} color={SILVER} finish="metal" />
      <B size={[s - 16, s - 16, 1]} pos={[socket.u, -socket.v, 5.2]} color="#2a2c31" />
      <B size={[4, s, 4]} pos={[socket.u + s / 2 + 4, -socket.v, 3]} color={SILVER} finish="metal" />
      {dimm.u.map((u) => (
        <group key={u}>
          <B size={[6.5, dimm.len + 8, 7]} pos={[u, -(dimm.v0 + dimm.len / 2), 3.5]} color={BLACK} />
          <B size={[7, 6, 9]} pos={[u, -(dimm.v0 + dimm.len + 6), 4.5]} color={accent} />
        </group>
      ))}
      {pcie.map((v, i) => (
        <B key={v} size={[89, 7.5, i === 0 ? 11 : 9]} pos={[52 + 44.5, -v, i === 0 ? 5.5 : 4.5]} color={i === 0 ? SILVER : BLACK} finish={i === 0 ? "metal" : "satin"} />
      ))}
      {m2.map((m, i) => (
        <B key={i} size={[84, 24, 0.5]} pos={[m.u + 40, -m.v, 0.25]} color={new Color(color).offsetHSL(0, 0, 0.06).getStyle()} />
      ))}
      <RB size={[Math.min(58, w * 0.24), 50, 10]} pos={[w - Math.min(58, w * 0.24) / 2 - 18, -(h - 70), 5]} color={accent} finish="metal" />
      <B size={[12, 52, 14]} pos={[atx24.u, -atx24.v, 7]} color={BLACK} />
      <B size={[20, 10, 12]} pos={[60, -7, 6]} color={BLACK} />
      {Array.from({ length: 6 }, (_, i) => (
        <Cyl key={i} r={3.2} h={9} pos={[60 + i * 9, -40, 4.5]} rot={[Math.PI / 2, 0, 0]} color="#3a3d44" seg={12} />
      ))}
      <B size={[40, 6, 7]} pos={[w - 40, -h + 8, 3.5]} color={BLACK} />
    </group>
  );
}

export function CpuModel({ it }: { it: RigItem }) {
  return (
    <group>
      <B size={[40, 40, 1.4]} pos={[0, 0, 0.7]} color={it.look.accent} />
      <RB size={[32, 32, 3.6]} pos={[0, 0, 3.2]} color={it.look.color} finish="metal" radius={1.2} />
      <B size={[3, 3, 0.3]} pos={[-17.5, -17.5, 1.5]} color="#d4af37" finish="metal" />
    </group>
  );
}

function FinStack({ size, z0, z1, color }: { size: [number, number]; z0: number; z1: number; color: string }) {
  const ref = useRef<InstancedMesh>(null);
  const count = Math.max(8, Math.floor((z1 - z0) / 2.4));
  useLayoutEffect(() => {
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      m.makeTranslation(0, 0, z0 + (i / (count - 1)) * (z1 - z0));
      ref.current!.setMatrixAt(i, m);
    }
    ref.current!.instanceMatrix.needsUpdate = true;
  }, [count, z0, z1]);
  return (
    <instancedMesh ref={ref} args={[undefined, material(color, "metal"), count]} castShadow>
      <boxGeometry args={[size[0], size[1], 0.6]} />
    </instancedMesh>
  );
}

export function CoolerModel({ it }: { it: RigItem }) {
  const hgt = it.size[2];
  const towers = it.extra?.towers ?? 1;
  const look = it.look;
  const xs = towers === 2 ? [-34, 34] : [0];
  return (
    <group>
      <B size={[42, 42, 8]} pos={[0, 0, 4]} color={COPPER} finish="metal" />
      {[-15, -5, 5, 15].map((x) => (
        <Cyl key={x} r={3.2} h={hgt - 12} pos={[x, 0, (hgt - 12) / 2 + 6]} rot={[Math.PI / 2, 0, 0]} color={COPPER} finish="metal" seg={10} />
      ))}
      {xs.map((x) => (
        <group key={x} position={[x, 0, 0]}>
          <FinStack size={[48, 124]} z0={42} z1={hgt - 8} color={look.color} />
          <RB size={[50, 126, 7]} pos={[0, 0, hgt - 3.5]} color={look.accent} />
        </group>
      ))}
      <Fan look={look} pos={[towers === 2 ? 0 : 40, 0, (hgt + 34) / 2]} size={120} depth={25} />
      {look.fans > 1 && towers === 1 && <Fan look={look} pos={[-40, 0, (hgt + 34) / 2]} size={120} depth={25} />}
      {look.fans > 1 && towers === 2 && <Fan look={look} pos={[72, 0, (hgt + 34) / 2]} size={120} depth={25} />}
    </group>
  );
}

export function PumpModel({ it }: { it: RigItem }) {
  const { color, accent, rgb } = it.look;
  return (
    <group>
      <B size={[60, 60, 10]} pos={[0, 0, 5]} color={accent} />
      <Cyl r={30} h={34} pos={[0, 0, 27]} rot={[Math.PI / 2, 0, 0]} color={color} />
      <Glow shape="ring" size={[26, 2.2, 0]} pos={[0, 0, 44.5]} color={rgb ?? "#d9e6ff"} base={0.05} peak={rgb ? 2.4 : 0.8} />
      <Cyl r={22} h={1} pos={[0, 0, 44.4]} rot={[Math.PI / 2, 0, 0]} color={accent} finish="glossy" />
    </group>
  );
}

export function RadiatorModel({ it }: { it: RigItem }) {
  const [len, , width] = it.size;
  const fans = it.extra?.radiatorFans ?? 2;
  const fanSize = width - 4;
  const look = it.look;
  return (
    <group>
      <B size={[len - 36, 27, width]} pos={[0, 13.5, 0]} color={look.color} finish="matte" />
      <B size={[18, 30, width]} pos={[-(len - 18) / 2, 13.5, 0]} color={look.accent} />
      <B size={[18, 30, width]} pos={[(len - 18) / 2, 13.5, 0]} color={look.accent} />
      {Array.from({ length: fans }, (_, i) => (
        <Fan key={i} look={look} size={fanSize} pos={[(i - (fans - 1) / 2) * (fanSize + 2), -12.5, 0]} rot={[0, 0, Math.PI / 2]} />
      ))}
    </group>
  );
}

export function RamModel({ it }: { it: RigItem }) {
  const { color, accent, rgb, finish } = it.look;
  return (
    <group>
      <B size={[1.2, 133, 31]} pos={[0, 0, 15.5]} color="#1f4d33" />
      <B size={[7, 133, 34]} pos={[0, 0, 20]} color={color} finish={finish} />
      {rgb ? <Glow size={[7.2, 126, 5]} pos={[0, 0, 39.5]} color={rgb} /> : <B size={[7.2, 126, 4]} pos={[0, 0, 39]} color={accent} />}
    </group>
  );
}

export function M2Model({ it }: { it: RigItem }) {
  return (
    <group>
      <B size={[80, 22, 0.8]} pos={[0, 0, 0.4]} color={it.look.color} />
      <B size={[17, 15, 1.2]} pos={[-18, 0, 1.4]} color="#15161a" />
      <B size={[17, 15, 1.2]} pos={[2, 0, 1.4]} color="#15161a" />
      <B size={[10, 10, 1]} pos={[22, 0, 1.3]} color="#15161a" />
      <B size={[56, 18, 0.25]} pos={[-6, 0, 2.1]} color={it.look.accent} />
    </group>
  );
}

export function DriveModel({ it }: { it: RigItem }) {
  const [x, y, z] = it.size;
  const hdd = it.kind === "hdd";
  return (
    <group>
      <RB size={[x, y, z]} pos={[x / 2, y / 2, z / 2]} color={hdd ? SILVER : it.look.color} finish={hdd ? "metal" : "satin"} radius={2} />
      <B size={[x * 0.7, 0.4, z * 0.6]} pos={[x * 0.45, y + 0.2, z / 2]} color={hdd ? "#eef0f2" : it.look.accent} />
    </group>
  );
}

export function GpuModel({ it }: { it: RigItem }) {
  const [L, t, H] = it.size;
  const { color, accent, rgb, finish, fans } = it.look;
  const n = Math.max(1, fans);
  const fanSize = Math.min(98, (L - 40) / n - 6);
  return (
    <group>
      <RB size={[L - 18, t - 5, H]} pos={[10 + (L - 18) / 2, -t / 2 - 2.5, H / 2]} color={color} finish={finish} radius={5} />
      <B size={[L - 22, 3, H - 6]} pos={[12 + (L - 22) / 2, -1.5, H / 2]} color={accent} finish="metal" />
      {Array.from({ length: n }, (_, i) => (
        <Fan key={i} look={{ ...it.look, accent: color, color: "#16171a" }} size={fanSize} depth={6} ring={false} pos={[22 + (L - 30) * ((i + 0.5) / n), -t - 1, H / 2]} rot={[0, 0, Math.PI / 2]} />
      ))}
      <B size={[1.5, t + 2, 120]} pos={[1, -t / 2, 62]} color={SILVER} finish="metal" />
      {[0, 1, 2].map((i) => (
        <B key={i} size={[2, 9, 14]} pos={[0, -t / 2 + 6 - i * 0, 30 + i * 26]} color="#0c0d10" />
      ))}
      <B size={[80, 1.6, 7]} pos={[60, -5, -2]} color="#d4af37" finish="metal" />
      <B size={[22, 9, 8]} pos={[L * 0.66, -t * 0.4, H + 3]} color={BLACK} />
      {rgb && <Glow size={[L * 0.45, 5, 1]} pos={[L * 0.42, -7, H + 0.6]} color={rgb} />}
    </group>
  );
}

export function CardModel({ it }: { it: RigItem }) {
  const [L, t, H] = it.size;
  return (
    <group>
      <B size={[L - 8, 1.6, H]} pos={[8 + (L - 8) / 2, -6, H / 2]} color={it.look.color} />
      <B size={[40, 10, 40]} pos={[60, -12, H / 2]} color="#2b2e34" finish="metal" />
      <B size={[1.5, t, 120]} pos={[1, -t / 2, 62]} color={SILVER} finish="metal" />
      <B size={[50, 1.6, 7]} pos={[40, -6, -2]} color="#d4af37" finish="metal" />
    </group>
  );
}

const labelCache = new Map<string, CanvasTexture>();
function psuLabel(watts: number | undefined): CanvasTexture {
  const key = String(watts ?? "");
  let t = labelCache.get(key);
  if (!t) {
    t = canvasTexture(256, 128, (g) => {
      g.fillStyle = "#1c1d21";
      g.fillRect(0, 0, 256, 128);
      g.fillStyle = "#e8eaed";
      g.font = "600 46px 'Segoe UI', system-ui, sans-serif";
      g.fillText(watts ? `${watts} W` : "POWER", 22, 76);
      g.fillStyle = "#8b9099";
      g.font = "500 18px 'Segoe UI', system-ui, sans-serif";
      g.fillText("FULLY MODULAR", 24, 104);
    });
    labelCache.set(key, t);
  }
  return t;
}

export function PsuModel({ it }: { it: RigItem }) {
  const [x, y, z] = it.size;
  const label = psuLabel(it.extra?.wattage);
  return (
    <group>
      <RB size={[x, y, z]} pos={[x / 2, y / 2, z / 2]} color={it.look.color} finish="matte" radius={3} />
      <mesh position={[x * 0.5, y * 0.5, z + 0.3]}>
        <planeGeometry args={[x * 0.62, y * 0.55]} />
        <meshStandardMaterial map={label} roughness={0.6} />
      </mesh>
      {[0, 1, 2, 3].map((i) => (
        <B key={i} size={[1, 12, 22]} pos={[x + 0.4, y * 0.3 + (i % 2) * 18, 25 + Math.floor(i / 2) * 32]} color="#08090b" />
      ))}
      <B size={[1, 22, 30]} pos={[-0.4, y * 0.6, z * 0.3]} color="#08090b" />
    </group>
  );
}

export function FanModel({ it }: { it: RigItem }) {
  return <Fan look={it.look} />;
}

/* ---------------------------------------------------------------- desk props */

export function makeLabel(slot: string, name: string): CanvasTexture {
  const key = `${slot}|${name}`;
  let t = labelCache.get(key);
  if (!t) {
    t = canvasTexture(512, 256, (g) => {
      g.fillStyle = "#c9a46a";
      g.fillRect(0, 0, 512, 256);
      g.fillStyle = "rgba(40,28,14,0.85)";
      g.font = "600 30px 'Segoe UI', system-ui, sans-serif";
      g.fillText(slot.toUpperCase(), 32, 64);
      g.font = "500 26px 'Segoe UI', system-ui, sans-serif";
      const words = name.split(" ");
      let line = "";
      let y = 120;
      for (const w of words) {
        if (g.measureText(`${line} ${w}`).width > 450 && line) {
          g.fillText(line, 32, y);
          line = w;
          y += 36;
          if (y > 210) break;
        } else line = line ? `${line} ${w}` : w;
      }
      if (y <= 210) g.fillText(line, 32, y);
    });
    labelCache.set(key, t);
  }
  return t;
}

export const deskTexture = (() => {
  let t: CanvasTexture | null = null;
  return () =>
    (t ??= canvasTexture(1024, 1024, (g) => {
      g.fillStyle = "#4a3a2e";
      g.fillRect(0, 0, 1024, 1024);
      for (let i = 0; i < 260; i++) {
        const y = Math.random() * 1024;
        g.strokeStyle = `rgba(${Math.random() > 0.5 ? "255,230,200" : "20,12,6"},${0.03 + Math.random() * 0.05})`;
        g.lineWidth = 1 + Math.random() * 3;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x / 140 + i) * 6);
        g.stroke();
      }
    }));
})();

export const matTexture = (() => {
  let t: CanvasTexture | null = null;
  return () =>
    (t ??= canvasTexture(512, 512, (g) => {
      g.fillStyle = "#2c3946";
      g.fillRect(0, 0, 512, 512);
      g.strokeStyle = "rgba(255,255,255,0.07)";
      g.lineWidth = 1;
      for (let i = 0; i <= 512; i += 32) {
        g.beginPath();
        g.moveTo(i, 0);
        g.lineTo(i, 512);
        g.moveTo(0, i);
        g.lineTo(512, i);
        g.stroke();
      }
    }));
})();
