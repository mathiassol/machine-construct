// World placement (mm) for every 3D item at a scene state: boxes on the table, parts in front of their
// box, on the motherboard (on the mat or in the case), in the case, or set aside. Plus camera framing.
import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import type { Focus, SceneState, Stage } from "@/domain/guide";
import type { ModelKind, Mount, Rig, RigItem, Vec3 } from "@/domain/rig";

export interface Pose {
  /** Board-mounted parts are placed relative to the motherboard so they travel with it. */
  frame: "world" | "board";
  p: Vector3;
  q: Quaternion;
  s: number;
  visible: boolean;
}

export interface BoxSpot {
  partUid: string;
  key: string;
  label: string;
  slot: string;
  center: Vector3;
  size: Vec3;
  big?: boolean;
}

export const CASE_CENTER = new Vector3(-330, 0, -60);
export const MAT_CENTER = new Vector3(240, 0, 190);
export const MONITOR = { pos: new Vector3(1060, 0, 150), rotY: -0.38, screenY: 330, screenW: 600, screenH: 338 };
const SPARES = new Vector3(-820, 0, 260);

const rot = (x = 0, y = 0, z = 0) => new Quaternion().setFromEuler(new Euler(x, y, z));
const mat = (p: Vector3 | Vec3, q = new Quaternion()) => new Matrix4().compose(Array.isArray(p) ? new Vector3(...p) : p, q, new Vector3(1, 1, 1));

/** Matrix for a mount: position plus Euler rotation or explicit axis directions. */
export function mountMatrix(m: Mount): Matrix4 {
  if (m.basis) {
    const [x, y, z] = m.basis.map((a) => new Vector3(...a));
    return new Matrix4().makeBasis(x, y, z).setPosition(...m.pos);
  }
  return mat(m.pos, m.rot ? rot(...m.rot) : rot());
}

export function caseMatrix(rig: Rig): Matrix4 {
  const c = rig.case;
  return mat(new Vector3(CASE_CENTER.x - c.d / 2, 0, CASE_CENTER.z - c.w / 2));
}

/** Board lying on the anti-static mat, components up, rear I/O edge away from the viewer. */
export function boardOnMat(rig: Rig): Matrix4 {
  const b = rig.board;
  return mat(new Vector3(MAT_CENTER.x - b.w / 2, 4, MAT_CENTER.z - b.h / 2), rot(-Math.PI / 2));
}

function boxSize(it: RigItem, rig: Rig, count: number): Vec3 {
  const [x, y, z] = it.size;
  switch (it.kind) {
    case "board": return [rig.board.w + 50, 70, rig.board.h + 50];
    case "cpu": return [95, 45, 115];
    case "cooler": return [170, z + 30, 150];
    case "pump": return [260, 150, 170];
    case "ram": return [165, 48, 70];
    case "m2": return [115, 26, 65];
    case "ssd": return [135, 32, 100];
    case "hdd": return [185, 52, 135];
    case "gpu": return [x + 70, 95, 175];
    case "psu": return [x + 50, y + 40, z + 40];
    case "fan": return [150, 36 * Math.min(count, 3) + 10, 150];
    case "card": return [175, 42, 120];
    default: return [x + 40, y + 40, z + 40];
  }
}

/** One box per new part, in rows behind the mat; the case box stands where the case will stand. */
export function boxSpots(rig: Rig, stages: Record<string, Stage>, mode: "new" | "upgrade"): BoxSpot[] {
  const spots: BoxSpot[] = [];
  const seen = new Set<string>();
  // One row along the back of the desk: rightwards from the mat, then leftwards past the case.
  // Keeping a single row means every unboxed part has free desk in front of its own box.
  const Z = -270;
  let right = -60;
  let left = CASE_CENTER.x - rig.case.d / 2 - 140;
  for (const it of rig.items) {
    if (it.ghost || seen.has(it.partUid) || it.kind === "panel" || it.kind === "radiator") continue;
    if (mode === "upgrade" && it.owned) continue;
    seen.add(it.partUid);
    if (it.kind === "case") {
      const c = rig.case;
      spots.push({ partUid: it.partUid, key: it.key, label: it.name, slot: "Case", center: new Vector3(CASE_CENTER.x, (c.h + 60) / 2, CASE_CENTER.z), size: [c.d + 60, c.h + 60, c.w + 60], big: true });
      continue;
    }
    const count = rig.items.filter((i) => i.partUid === it.partUid).length;
    const size = boxSize(it, rig, count);
    let cx: number;
    if (right + size[0] <= 1500) {
      cx = right + size[0] / 2;
      right += size[0] + 26;
    } else {
      cx = left - size[0] / 2;
      left -= size[0] + 26;
    }
    spots.push({ partUid: it.partUid, key: it.key, label: it.name, slot: it.slot, center: new Vector3(cx, size[1] / 2, Z - size[2] / 2), size });
  }
  void stages;
  return spots;
}

/** Orientation and height for a part resting on the table. */
function restPose(kind: ModelKind, size: Vec3): { q: Quaternion; y: number } {
  switch (kind) {
    case "cpu":
    case "m2":
    case "pump":
    case "cooler":
      return { q: rot(-Math.PI / 2), y: 0 };
    case "ram":
      return { q: rot(0, 0, Math.PI / 2), y: 3.5 };
    case "gpu":
    case "card":
      return { q: rot(), y: size[1] };
    case "fan":
      return { q: rot(0, 0, Math.PI / 2), y: 12.5 };
    case "radiator":
      return { q: rot(), y: size[1] / 2 };
    default:
      return { q: rot(), y: 0 };
  }
}

function halfExtents(size: Vec3, q: Quaternion): Vector3 {
  const out = new Vector3();
  for (const axis of [new Vector3(size[0] / 2, 0, 0), new Vector3(0, size[1] / 2, 0), new Vector3(0, 0, size[2] / 2)]) {
    const v = axis.applyQuaternion(q);
    out.x += Math.abs(v.x);
    out.y += Math.abs(v.y);
    out.z += Math.abs(v.z);
  }
  return out;
}

/** Point in the model's local frame at the middle of its bounding box (models have different origins). */
export function localCenter(kind: ModelKind, size: Vec3): Vector3 {
  const [x, y, z] = size;
  switch (kind) {
    case "case":
    case "psu":
    case "ssd":
    case "hdd":
      return new Vector3(x / 2, y / 2, z / 2);
    case "panel":
      return new Vector3(x / 2, y / 2, 2);
    case "board":
      return new Vector3(x / 2, -y / 2, 0);
    case "gpu":
    case "card":
      return new Vector3(x / 2, -y / 2, z / 2);
    case "cpu":
    case "cooler":
    case "pump":
    case "ram":
    case "m2":
      return new Vector3(0, 0, z / 2);
    default:
      return new Vector3();
  }
}

export interface Layout {
  poses: Record<string, Pose>;
  boxes: BoxSpot[];
  matrices: { case: Matrix4; board: Matrix4 };
}

export function layoutScene(rig: Rig, state: SceneState, mode: "new" | "upgrade"): Layout {
  const caseM = caseMatrix(rig);
  const boardItem = rig.items.find((i) => i.key === "board")!;
  const boardStage = state.stages[boardItem.partUid];
  const boardM = boardStage === "mounted" ? caseM.clone().multiply(mountMatrix(rig.boardMount)) : boardOnMat(rig);
  const boxes = boxSpots(rig, state.stages, mode);
  const boxOf = (uid: string) => boxes.find((b) => b.partUid === uid);
  const poses: Record<string, Pose> = {};
  const spareIndex = { n: 0 };
  const siblings: Record<string, number> = {};

  for (const it of rig.items) {
    const stage = state.stages[it.partUid];
    const idx = (siblings[it.partUid] = (siblings[it.partUid] ?? -1) + 1);
    let m: Matrix4;
    let visible = true;
    let s = 1;

    if (it.kind === "case") {
      m = caseM.clone();
      visible = stage !== "box";
    } else if (it.kind === "panel") {
      const onCase = stage === "box" || state.panelOn;
      m = onCase ? caseM.clone().multiply(mountMatrix(it.mount)) : mat(new Vector3(CASE_CENTER.x - rig.case.d / 2, 3, CASE_CENTER.z + rig.case.w / 2 + 70), rot(-Math.PI / 2));
      visible = stage !== "box";
    } else if (it.kind === "board" && it.ghost) {
      m = stage === "removed" ? mat(SPARES.clone().add(new Vector3(0, 6, 0)), rot(-Math.PI / 2)) : caseM.clone().multiply(mountMatrix(rig.boardMount));
    } else if (it.kind === "board") {
      m = boardM.clone();
      if (stage === "box") {
        const b = boxOf(it.partUid);
        m = mat(b ? b.center : MAT_CENTER, rot(-Math.PI / 2));
        visible = false;
        s = 0.4;
      }
    } else if (stage === "mounted" && it.parent === "board") {
      const p = new Vector3();
      const q = new Quaternion();
      mountMatrix(it.mount).decompose(p, q, new Vector3());
      poses[it.key] = { frame: "board", p, q, s: 1, visible: true };
      continue;
    } else if (stage === "mounted") {
      m = caseM.clone().multiply(mountMatrix(it.mount));
    } else if (stage === "removed") {
      const r = restPose(it.kind, it.size);
      const n = spareIndex.n++;
      m = mat(SPARES.clone().add(new Vector3((n % 2) * 320, r.y, Math.floor(n / 2) * 200 - 260)), r.q);
    } else {
      // In the box (hidden, ready to rise out) or resting in front of it.
      const b = boxOf(it.partUid);
      const r = restPose(it.kind, it.size);
      const base = b ? b.center.clone() : MAT_CENTER.clone();
      if (stage === "box") {
        m = mat(base, r.q);
        visible = false;
        s = 0.4;
      } else {
        // Rest the part's real bounding box on the desk just in front of its own box.
        const half = halfExtents(it.size, r.q);
        const siblingsCount = rig.items.filter((x) => x.partUid === it.partUid).length;
        const spread = (idx - (siblingsCount - 1) / 2) * (half.x * 2 + 12);
        const frontEdge = b ? b.center.z + b.size[2] / 2 + 30 : MAT_CENTER.z;
        const c = new Vector3(base.x + spread, half.y, frontEdge + half.z);
        m = mat(c.sub(localCenter(it.kind, it.size).applyQuaternion(r.q)), r.q);
      }
    }
    const p = new Vector3();
    const q = new Quaternion();
    m.decompose(p, q, new Vector3());
    poses[it.key] = { frame: "world", p, q, s, visible };
  }
  return { poses, boxes, matrices: { case: caseM, board: boardM } };
}

export function worldCenter(rig: Rig, layout: Layout, key: string): Vector3 {
  const it = rig.items.find((i) => i.key === key);
  const pose = layout.poses[key];
  if (!it || !pose) return CASE_CENTER.clone();
  const c = localCenter(it.kind, it.size).applyQuaternion(pose.q).add(pose.p);
  return pose.frame === "board" ? c.applyMatrix4(layout.matrices.board) : c;
}

/** Camera position, target and subject radius (mm) for a focus. */
export function cameraFor(focus: Focus, rig: Rig, layout: Layout): { pos: Vector3; target: Vector3; radius: number } {
  const r = cameraPreset(focus, rig, layout);
  return { ...r, radius: subjectRadius(focus, rig, layout) };
}

function subjectRadius(focus: Focus, rig: Rig, layout: Layout): number {
  const c = rig.case;
  switch (focus.kind) {
    case "table": {
      const xs = layout.boxes.filter((b) => !b.big).flatMap((b) => [b.center.x - b.size[0] / 2, b.center.x + b.size[0] / 2]);
      return xs.length ? (Math.max(...xs) - Math.min(...xs)) / 2 + 120 : 500;
    }
    case "board": return 230;
    case "case": return Math.max(c.h, c.d) * 0.6;
    case "item": {
      const it = rig.items.find((i) => i.key === focus.key);
      if (!it) return 300;
      const own = Math.max(...it.size) * 0.75 + 70;
      // Parts inside the case keep some of the case in frame so you can see where they go.
      const inCase = layout.poses[it.key]?.frame === "board" ? layout.matrices.board.elements[12] < MAT_CENTER.x - 250 : it.parent === "case";
      return inCase ? Math.max(own, Math.max(c.h, c.d) * 0.4) : own;
    }
    case "monitor": return 400;
    case "showcase": return (MONITOR.pos.x - CASE_CENTER.x) / 2 + 260;
    default: return 1150;
  }
}

function cameraPreset(focus: Focus, rig: Rig, layout: Layout): { pos: Vector3; target: Vector3 } {
  const c = rig.case;
  const caseMid = new Vector3(CASE_CENTER.x, c.h * 0.55, CASE_CENTER.z);
  switch (focus.kind) {
    case "table": {
      const xs = layout.boxes.filter((b) => !b.big).map((b) => b.center.x);
      const mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : 400;
      return { target: new Vector3(mid, 40, -200), pos: new Vector3(mid + 60, 950, 900) };
    }
    case "board": {
      const t = focus.key ? worldCenter(rig, layout, focus.key) : MAT_CENTER.clone();
      return { target: t, pos: t.clone().add(new Vector3(60, 430, 360)) };
    }
    case "case":
      return c.layout.access === "top"
        ? { target: caseMid, pos: caseMid.clone().add(new Vector3(200, 900 + c.w * 0.6, 520)) }
        : { target: caseMid, pos: caseMid.clone().add(new Vector3(260, 170, 760 + c.h * 0.7)) };
    case "item": {
      const t = focus.key ? worldCenter(rig, layout, focus.key) : caseMid;
      const inCase = t.x < CASE_CENTER.x + c.d / 2 + 20 && t.z < CASE_CENTER.z + c.w;
      const fromTop = c.layout.access === "top";
      // Parts on a lower deck (under a lying motherboard) are reached from the front.
      const lowerDeck = inCase && c.floor > 0 && t.y < c.floor - 4;
      const offset = !inCase ? new Vector3(40, 380, 380) : lowerDeck ? new Vector3(720, 140, 260) : fromTop ? new Vector3(90, 560, 260) : new Vector3(150, 110, 620);
      return { target: t, pos: t.clone().add(offset) };
    }
    case "monitor": {
      const t = new Vector3(MONITOR.pos.x, MONITOR.screenY, MONITOR.pos.z);
      const n = new Vector3(0, 0, 1).applyAxisAngle(new Vector3(0, 1, 0), MONITOR.rotY);
      return { target: t, pos: t.clone().add(n.multiplyScalar(820)).add(new Vector3(0, 40, 0)) };
    }
    case "showcase": {
      const t = new Vector3((CASE_CENTER.x + MONITOR.pos.x) / 2, 250, 20);
      return { target: t, pos: t.clone().add(new Vector3(-120, 380, 1300)) };
    }
    default:
      return { target: new Vector3(300, 180, -40), pos: new Vector3(420, 900, 1650) };
  }
}
