import { CameraControls, Edges, Environment, Html, Lightformer, RoundedBox, type EdgesRef } from "@react-three/drei";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { CanvasTexture, CatmullRomCurve3, Group, MathUtils, Matrix4, MeshBasicMaterial, Quaternion, SRGBColorSpace, Vector3 } from "three";
import type { SceneState } from "@/domain/guide";
import type { Rig, RigItem } from "@/domain/rig";
import { boxSpots, cameraFor, layoutScene, localCenter, MAT_CENTER, MONITOR, type BoxSpot, type Layout } from "./poses";
import {
  B,
  BoardModel,
  CardModel,
  CaseModel,
  CoolerModel,
  CpuModel,
  deskTexture,
  DriveModel,
  FanModel,
  GpuModel,
  M2Model,
  makeLabel,
  material,
  matTexture,
  PanelModel,
  PowerCtx,
  PsuModel,
  PumpModel,
  RadiatorModel,
  RamModel,
} from "./models";
import { drawScreen, type ScreenInfo } from "./screens";

const S = 0.01; // mm → scene units
const TRACE = "#8b6cff";

export interface GuideSceneProps {
  rig: Rig;
  state: SceneState;
  mode: "new" | "upgrade";
  screen: ScreenInfo;
  dark: boolean;
  /** Changes whenever the camera should re-frame (new step, reset). */
  frameKey: string;
  autoRotate?: boolean;
  onPick?(item: RigItem): void;
}

export default function GuideScene(props: GuideSceneProps) {
  const bg = props.dark ? "#0f1013" : "#eceef1";
  return (
    <Canvas
      shadows
      dpr={[1, 2]}
      gl={{ antialias: true, powerPreference: "high-performance", toneMappingExposure: 1.45 }}
      camera={{ fov: 34, near: 0.1, far: 200, position: [3.2, 10.5, 20.5] }}
      fallback={<div className="flex h-full items-center justify-center text-[13px] text-muted-foreground">3D isn't available on this computer. The steps work without it.</div>}
      style={{ background: bg }}
    >
      <color attach="background" args={[bg]} />
      <fog attach="fog" args={[bg, 42, 110]} />
      <SceneContent {...props} />
    </Canvas>
  );
}

function SceneContent({ rig, state, mode, screen, dark, frameKey, autoRotate, onPick }: GuideSceneProps) {
  const layout = useMemo(() => layoutScene(rig, state, mode), [rig, state, mode]);
  const power = useRef({ current: state.powered ? 1 : 0 });
  const [hover, setHover] = useState<string | null>(null);

  return (
    <PowerCtx.Provider value={power.current}>
      <Lights dark={dark} powered={state.powered} rig={rig} />
      <CameraRig rig={rig} layout={layout} state={state} frameKey={frameKey} autoRotate={autoRotate} />
      <group scale={S}>
        <Desk dark={dark} />
        <Boxes boxes={layout.boxes} stages={state.stages} />
        <Items rig={rig} layout={layout} state={state} power={power.current} hover={hover} setHover={setHover} onPick={onPick} />
        <Monitor screen={state.screen} info={screen} powered={state.powered} />
        <Cables rig={rig} layout={layout} state={state} />
      </group>
    </PowerCtx.Provider>
  );
}

function Lights({ dark, powered, rig }: { dark: boolean; powered: boolean; rig: Rig }) {
  const glow = useRef<import("three").PointLight>(null);
  const rgb = rig.items.find((i) => i.look.rgb)?.look.rgb ?? "#9db4ff";
  useFrame((_, dt) => {
    if (glow.current) glow.current.intensity = MathUtils.damp(glow.current.intensity, powered ? 2.2 : 0, 3, dt);
  });
  const c = rig.case;
  return (
    <>
      <hemisphereLight args={[dark ? "#d6deff" : "#ffffff", dark ? "#3a2d22" : "#b9a78f", dark ? 1.1 : 1.3]} />
      <directionalLight
        castShadow
        position={[7, 14, 9]}
        intensity={dark ? 2.6 : 2.8}
        shadow-mapSize={[2048, 2048]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-camera-left={-16}
        shadow-camera-right={16}
        shadow-camera-top={12}
        shadow-camera-bottom={-12}
      />
      <directionalLight position={[-9, 6, 5]} intensity={0.9} color="#dbe4ff" />
      <directionalLight position={[2, 4, 14]} intensity={0.9} />
      {/* A work light inside the case so dark parts stay readable. */}
      <pointLight position={[-3.3, (c.h * 0.62) / 100, -0.6 + c.w / 200]} distance={7} decay={1.6} intensity={1.6} color="#fff4e6" />
      <pointLight ref={glow} position={[-3.3, (c.h * 0.55) / 100, -0.6]} distance={6} decay={2} color={rgb} intensity={0} />
      <Environment resolution={128}>
        <Lightformer intensity={4} position={[0, 6, 4]} scale={[14, 4, 1]} />
        <Lightformer intensity={2.4} position={[-8, 3, -2]} rotation-y={Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer intensity={1.6} position={[8, 2, -4]} rotation-y={-Math.PI / 2} scale={[10, 3, 1]} />
        <Lightformer intensity={1.2} position={[0, 2, 9]} rotation-y={Math.PI} scale={[12, 3, 1]} />
      </Environment>
    </>
  );
}

function CameraRig({ rig, layout, state, frameKey, autoRotate }: { rig: Rig; layout: Layout; state: SceneState; frameKey: string; autoRotate?: boolean }) {
  const ref = useRef<CameraControls>(null);
  const first = useRef(true);
  const aspect = useThree((s) => s.size.width / Math.max(1, s.size.height));
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const { pos, target, radius } = cameraFor(state.focus, rig, layout);
    // Keep the preset's angle; move back until the subject fits the narrower field of view.
    const vfov = (34 * Math.PI) / 180;
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const need = (radius * 1.08) / Math.sin(Math.min(vfov, hfov) / 2);
    const offset = pos.clone().sub(target);
    offset.setLength(Math.max(offset.length() * 0.8, need));
    pos.copy(target).add(offset);
    void c.setLookAt(pos.x * S, pos.y * S, pos.z * S, target.x * S, target.y * S, target.z * S, !first.current);
    first.current = false;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [frameKey, state.focus.kind, state.focus.key, Math.round(aspect * 5)]);
  useFrame((_, dt) => {
    if (autoRotate && ref.current && !ref.current.active) ref.current.azimuthAngle += dt * 0.05;
  });
  return <CameraControls ref={ref} makeDefault smoothTime={0.55} minDistance={1.6} maxDistance={34} maxPolarAngle={Math.PI / 2 - 0.06} dollySpeed={0.6} />;
}

function Desk({ dark }: { dark: boolean }) {
  const wood = useMemo(() => {
    const t = deskTexture();
    t.wrapS = t.wrapT = 1000;
    t.repeat.set(3, 2);
    return t;
  }, []);
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[150, -0.5, 0]} receiveShadow>
        <planeGeometry args={[4400, 2600]} />
        <meshStandardMaterial map={wood} color={dark ? "#9c8a7c" : "#d9c9b8"} roughness={0.7} metalness={0.05} />
      </mesh>
      <mesh position={[MAT_CENTER.x, 1, MAT_CENTER.z]} receiveShadow>
        <boxGeometry args={[600, 2, 440]} />
        <meshStandardMaterial map={matTexture()} roughness={0.95} />
      </mesh>
    </group>
  );
}

/* ---------------------------------------------------------------- boxes */

function Boxes({ boxes, stages }: { boxes: BoxSpot[]; stages: SceneState["stages"] }) {
  return (
    <>
      {boxes.map((b) => (
        <PartBox key={b.partUid} spot={b} open={stages[b.partUid] !== "box"} gone={stages[b.partUid] === "mounted" || stages[b.partUid] === "removed"} />
      ))}
    </>
  );
}

const PartBox = memo(function PartBox({ spot, open, gone }: { spot: BoxSpot; open: boolean; gone: boolean }) {
  const group = useRef<Group>(null);
  const lid = useRef<Group>(null);
  const label = useMemo(() => makeLabel(spot.slot, spot.label), [spot.slot, spot.label]);
  const [x, y, z] = spot.size;
  const t = 5;
  const kraft = "#a7804c";
  const mat = useMemo(() => new MeshBasicMaterial({ map: label }), [label]);
  useFrame((_, dt) => {
    if (lid.current) lid.current.rotation.x = MathUtils.damp(lid.current.rotation.x, open ? -1.95 : 0, 4, dt);
    const g = group.current;
    if (!g) return;
    if (spot.big) {
      // The case box lifts off and disappears.
      g.position.y = MathUtils.damp(g.position.y, open ? spot.center.y + 1600 : spot.center.y, 2.4, dt);
      g.visible = g.position.y < spot.center.y + 1400;
    } else {
      // Once its part is installed the empty box is cleared off the desk.
      const s = MathUtils.damp(g.scale.x, gone ? 0.001 : 1, 3.5, dt);
      g.scale.setScalar(s);
      g.visible = s > 0.02;
    }
  });
  return (
    <group ref={group} position={spot.center.toArray()}>
      <B size={[x, t, z]} pos={[0, -y / 2 + t / 2, 0]} color={kraft} finish="matte" />
      <B size={[x, y, t]} pos={[0, 0, z / 2 - t / 2]} color={kraft} finish="matte" />
      <B size={[x, y, t]} pos={[0, 0, -z / 2 + t / 2]} color={kraft} finish="matte" />
      <B size={[t, y, z]} pos={[x / 2 - t / 2, 0, 0]} color={kraft} finish="matte" />
      <B size={[t, y, z]} pos={[-x / 2 + t / 2, 0, 0]} color={kraft} finish="matte" />
      <B size={[x - 2 * t, 1, z - 2 * t]} pos={[0, -y / 2 + t + 0.5, 0]} color="#7a5d37" finish="matte" />
      <group ref={lid} position={[0, y / 2, -z / 2]}>
        <B size={[x + 2, t, z + 2]} pos={[0, t / 2, z / 2]} color={kraft} finish="matte" />
        <mesh position={[0, t + 0.3, z / 2]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
          <planeGeometry args={[Math.min(x * 0.86, z * 1.7), Math.min(x * 0.86, z * 1.7) / 2]} />
        </mesh>
      </group>
    </group>
  );
});

/* ---------------------------------------------------------------- items + animation */

function Model({ it, rig }: { it: RigItem; rig: Rig }) {
  switch (it.kind) {
    case "case": return <CaseModel it={it} board={rig.board} boardAt={rig.boardAt} shroud={rig.case.shroud} />;
    case "panel": return <PanelModel it={it} />;
    case "board": return <BoardModel it={it} layout={rig.board} />;
    case "cpu": return <CpuModel it={it} />;
    case "cooler": return <CoolerModel it={it} />;
    case "pump": return <PumpModel it={it} />;
    case "radiator": return <RadiatorModel it={it} />;
    case "ram": return <RamModel it={it} />;
    case "m2": return <M2Model it={it} />;
    case "ssd":
    case "hdd": return <DriveModel it={it} />;
    case "gpu": return <GpuModel it={it} />;
    case "card": return <CardModel it={it} />;
    case "psu": return <PsuModel it={it} />;
    case "fan": return <FanModel it={it} />;
  }
}

interface Live {
  frame: "world" | "board";
  p: Vector3;
  q: Quaternion;
  s: number;
  init: boolean;
}

function Items({ rig, layout, state, power, hover, setHover, onPick }: { rig: Rig; layout: Layout; state: SceneState; power: { current: number }; hover: string | null; setHover(k: string | null): void; onPick?(it: RigItem): void }) {
  const groups = useRef(new Map<string, Group>());
  const live = useRef(new Map<string, Live>());
  const board = useRef(new Matrix4());
  const tmp = useMemo(() => ({ m: new Matrix4(), inv: new Matrix4(), p: new Vector3(), q: new Quaternion(), s: new Vector3() }), []);
  const highlight = useMemo(() => new Set(state.highlight), [state.highlight]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    power.current = MathUtils.damp(power.current, state.powered ? 1 : 0, 2.2, dt);
    const k = 1 - Math.exp(-5 * dt);
    const step = (key: string) => {
      const target = layout.poses[key];
      const g = groups.current.get(key);
      if (!target || !g) return;
      let l = live.current.get(key);
      if (!l) {
        l = { frame: target.frame, p: target.p.clone(), q: target.q.clone(), s: target.s, init: true };
        live.current.set(key, l);
      }
      if (l.frame !== target.frame) {
        // Re-express the current pose in the new frame so the move is continuous.
        tmp.m.compose(l.p, l.q, tmp.s.set(1, 1, 1));
        if (target.frame === "board") tmp.m.premultiply(tmp.inv.copy(board.current).invert());
        else tmp.m.premultiply(board.current);
        tmp.m.decompose(l.p, l.q, tmp.s);
        l.frame = target.frame;
      }
      l.p.lerp(target.p, k);
      l.q.slerp(target.q, k);
      l.s = MathUtils.lerp(l.s, target.s, k);
      if (l.frame === "board") {
        tmp.m.compose(l.p, l.q, tmp.s.set(1, 1, 1)).premultiply(board.current);
        tmp.m.decompose(g.position, g.quaternion, tmp.s);
      } else {
        g.position.copy(l.p);
        g.quaternion.copy(l.q);
      }
      g.scale.setScalar(l.s);
      g.visible = target.visible;
    };
    step("board");
    const bl = live.current.get("board");
    if (bl) board.current.compose(bl.p, bl.q, tmp.s.set(1, 1, 1));
    for (const it of rig.items) if (it.key !== "board") step(it.key);
  });

  return (
    <>
      {rig.items.map((it) => (
        <group
          key={it.key}
          ref={(g) => {
            if (g) groups.current.set(it.key, g);
            else groups.current.delete(it.key);
          }}
          onPointerOver={(e) => {
            e.stopPropagation();
            setHover(it.key);
          }}
          onPointerOut={() => setHover(null)}
          onClick={(e) => {
            e.stopPropagation();
            onPick?.(it);
          }}
        >
          <Model it={it} rig={rig} />
          {(highlight.has(it.key) || hover === it.key) && it.kind !== "case" && it.kind !== "panel" && <Outline it={it} pulse={highlight.has(it.key)} />}
          {hover === it.key && (
            <Html position={localCenter(it.kind, it.size).add(new Vector3(0, 0, 0)).toArray()} center distanceFactor={undefined} zIndexRange={[20, 0]} style={{ pointerEvents: "none" }}>
              <div className="whitespace-nowrap rounded-md border bg-popover/95 px-2 py-1 text-[11.5px] text-popover-foreground shadow-md">
                {it.name}
                {it.ghost ? "" : it.owned ? " · already yours" : ""}
              </div>
            </Html>
          )}
        </group>
      ))}
    </>
  );
}

function Outline({ it, pulse }: { it: RigItem; pulse: boolean }) {
  const ref = useRef<EdgesRef>(null);
  const c = localCenter(it.kind, it.size);
  const size = it.kind === "board" ? [it.size[0], it.size[1], 40] : it.size;
  useFrame(({ clock }) => {
    const m = ref.current?.material;
    if (m) {
      m.transparent = true;
      m.opacity = pulse ? 0.55 + Math.sin(clock.elapsedTime * 4) * 0.35 : 0.6;
    }
  });
  const pad = 6;
  return (
    <mesh position={it.kind === "board" ? [c.x, c.y, 18] : c.toArray()} raycast={() => null}>
      <boxGeometry args={[size[0] + pad, size[1] + pad, size[2] + pad]} />
      <meshBasicMaterial visible={false} />
      <Edges ref={ref} color={TRACE} />
    </mesh>
  );
}

/* ---------------------------------------------------------------- monitor */

function Monitor({ screen, info, powered }: { screen: SceneState["screen"]; info: ScreenInfo; powered: boolean }) {
  const canvas = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = 1024;
    c.height = 576;
    return c;
  }, []);
  const tex = useMemo(() => {
    const t = new CanvasTexture(canvas);
    t.colorSpace = SRGBColorSpace;
    t.anisotropy = 8;
    return t;
  }, [canvas]);
  const shown = powered ? screen : "off";
  useEffect(() => {
    drawScreen(canvas, shown, info);
    tex.needsUpdate = true;
  }, [canvas, tex, shown, info]);
  const { screenW: w, screenH: h, screenY } = MONITOR;
  const bezel = "#131418";
  return (
    <group position={MONITOR.pos.toArray()} rotation={[0, MONITOR.rotY, 0]}>
      <RoundedBox args={[250, 10, 190]} radius={4} position={[0, 5, -30]} material={material("#2a2c31", "metal")} castShadow receiveShadow />
      <B size={[44, screenY - 30, 26]} pos={[0, (screenY - 30) / 2, -70]} color="#2a2c31" finish="metal" />
      <RoundedBox args={[w + 22, h + 22, 24]} radius={6} position={[0, screenY, -52]} material={material(bezel, "satin")} castShadow />
      <mesh position={[0, screenY, -39.6]}>
        <planeGeometry args={[w, h]} />
        <meshBasicMaterial map={tex} toneMapped={false} />
      </mesh>
      <B size={[380, 16, 128]} pos={[-40, 8, 210]} color="#1c1d21" />
      <B size={[360, 2, 110]} pos={[-40, 17, 210]} color="#2c2e34" />
      <RoundedBox args={[62, 26, 104]} radius={12} position={[230, 13, 215]} material={material("#1c1d21", "satin")} castShadow />
    </group>
  );
}

/* ---------------------------------------------------------------- cables */

function Tube({ points, r, color = "#101114" }: { points: Vector3[]; r: number; color?: string }) {
  const curve = useMemo(() => new CatmullRomCurve3(points), [points]);
  return (
    <mesh material={material(color, "matte")} castShadow>
      <tubeGeometry args={[curve, 40, r, 10, false]} />
    </mesh>
  );
}

function Cables({ rig, layout, state }: { rig: Rig; layout: Layout; state: SceneState }) {
  const boardItem = rig.items.find((i) => i.key === "board")!;
  const boardIn = state.stages[boardItem.partUid] === "mounted";
  const cm = layout.matrices.case;
  const curves = useMemo(() => {
    if (!state.cables || !boardIn) return [];
    const [bx, by, bz] = rig.boardAt;
    const b = rig.board;
    const v = (x: number, y: number, z: number) => new Vector3(x, y, z).applyMatrix4(cm);
    const out: { points: Vector3[]; r: number; color?: string }[] = [
      { points: [v(bx + b.atx24.u + 6, by - b.atx24.v, bz + 10), v(bx + b.w + 6, by - b.atx24.v, bz + 14), v(bx + b.w + 14, by - b.atx24.v - 12, 2), v(bx + b.w + 14, by - b.atx24.v - 30, -6)], r: 9 },
      { points: [v(bx + 60, by - 2, bz + 10), v(bx + 62, by + 8, bz + 12), v(bx + 66, by + 14, 2), v(bx + 70, by + 14, -6)], r: 4.5 },
    ];
    const gpu = rig.items.find((i) => i.kind === "gpu" && !i.ghost && state.stages[i.partUid] === "mounted");
    if (gpu) {
      const gx = bx + gpu.mount.pos[0] + gpu.size[0] * 0.66;
      const gy = by + gpu.mount.pos[1] - gpu.size[1] * 0.4;
      const gz = bz + gpu.mount.pos[2] + gpu.size[2] + 6;
      const floor = (rig.case.shroud || 20) + 2;
      out.push({ points: [v(gx, gy, gz), v(gx + 10, gy - 30, gz + 18), v(gx + 20, floor + 40, rig.case.w - 30), v(gx + 24, floor, rig.case.w - 40)], r: 4.5 });
    }
    const pump = rig.items.find((i) => i.kind === "pump" && state.stages[i.partUid] === "mounted");
    const rad = rig.items.find((i) => i.kind === "radiator" && state.stages[i.partUid] === "mounted");
    if (pump && rad) {
      const px = bx + pump.mount.pos[0];
      const py = by + pump.mount.pos[1];
      const pz = bz + pump.mount.pos[2] + 40;
      const [rx, ry, rz] = rad.mount.pos;
      const end = rx - rad.size[0] / 2 + 12;
      for (const dz of [-14, 14]) {
        out.push({ points: [v(px + 26, py + 6, pz - 6 + dz * 0.3), v(px + 60, py + 50, pz + 10 + dz), v(end, ry - 60, rz + dz), v(end, ry - 12, rz + dz)], r: 6, color: "#15161a" });
      }
    }
    return out;
  }, [state.cables, state.stages, boardIn, rig, cm]);
  return (
    <>
      {curves.map((c, i) => (
        <Tube key={i} points={c.points} r={c.r} color={c.color} />
      ))}
    </>
  );
}

export { boxSpots };
