/** Pure screen and path maths for the room: no React, no store. */
import { CatmullRomCurve3, MathUtils, PerspectiveCamera, Plane, Raycaster, Vector2, Vector3, type Camera } from 'three';
import { ANCHOR_POSITION, SIZE, placePosition, type Vec3 } from '../lesson/layout';
import { ANCHORS, MOVABLES, SPOTS, sameSpot, type Movable, type Spot } from '../lesson/words';

export type Size = { width: number; height: number };

/** Everything that must stay on screen: furniture corners and every slot an object can occupy. */
const FRAMED: Vector3[] = [];
const addBounds = ([x, y, z]: Vec3, [w, h, d]: readonly [number, number, number]) => {
  for (const sx of [-0.5, 0.5])
    for (const sy of [0, 1]) for (const sz of [-0.5, 0.5]) FRAMED.push(new Vector3(x + sx * w, y + sy * h, z + sz * d));
};
for (const a of ANCHORS) addBounds(ANCHOR_POSITION[a], SIZE[a]);
for (const m of MOVABLES) for (const spot of [null, ...SPOTS]) addBounds(placePosition(m, spot), SIZE[m]);

const LOOK_AT = new Vector3(0, 0.35, 0.2);
const v = new Vector3();

/** Fits FRAMED into the part of the viewport the HTML UI leaves free, whatever the aspect. */
export function frameRoom(camera: PerspectiveCamera, { width, height }: Size) {
  const portrait = width < height;
  const small = Math.min(width, height) < 600;
  const top = 0.12;
  const bottom = small ? 0.4 : 0.32;
  const margin = small ? 10 : 48;
  const maxWidth = 2 - (4 * margin) / width;
  const maxHeight = 2 * (1 - top - bottom);
  const pitch = MathUtils.degToRad(portrait ? 34 : 30);

  camera.clearViewOffset();
  camera.fov = portrait ? 46 : 28;
  camera.aspect = width / height;
  camera.near = 0.5;
  camera.far = 60;

  const extentsAt = (distance: number) => {
    camera.position.set(0, Math.sin(pitch), Math.cos(pitch)).multiplyScalar(distance).add(LOOK_AT);
    camera.lookAt(LOOK_AT);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
    for (const p of FRAMED) {
      v.copy(p).project(camera);
      x0 = Math.min(x0, v.x);
      x1 = Math.max(x1, v.x);
      y0 = Math.min(y0, v.y);
      y1 = Math.max(y1, v.y);
    }
    return { w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2 };
  };

  let near = 3;
  let far = 50;
  for (let i = 0; i < 24; i++) {
    const mid = (near + far) / 2;
    const e = extentsAt(mid);
    if (e.w > maxWidth || e.h > maxHeight) near = mid;
    else far = mid;
  }
  const { cx, cy } = extentsAt(far);
  const freeCentre = bottom - top; // NDC y of the middle of the free area
  camera.setViewOffset(width, height, (cx * width) / 2, ((freeCentre - cy) * height) / 2, width, height);
}

/** Projects a world point to CSS pixels inside the canvas. */
export function toScreen(point: Vector3, camera: Camera, { width, height }: Size) {
  v.copy(point).project(camera);
  return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
}

const a = new Vector3();
const b = new Vector3();
/** Length in pixels of one metre, measured vertically at a point. */
export function pixelsPerMetre(at: Vector3, camera: Camera, size: Size) {
  const p = toScreen(a.copy(at), camera, size);
  const q = toScreen(b.copy(at).setX(at.x + 1), camera, size);
  return Math.hypot(p.x - q.x, p.y - q.y);
}

const raycaster = new Raycaster();
const ndc = new Vector2();
/** The ray from the camera through a canvas point. */
export function rayThrough(x: number, y: number, camera: Camera, size: Size) {
  raycaster.setFromCamera(ndc.set((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
  return raycaster.ray;
}

const plane = new Plane();
const facing = new Vector3();
/** A held object travels on a plane facing the camera, in front of all furniture. */
const FRONT = new Vector3(0, 0.3, 1.32);
const deep = new Vector3();

/**
 * Base position of a dragged object whose centre must appear at a canvas point. `from` is where it was
 * grabbed; `lift` (0..1) brings it forward along the line of sight, so on screen it never slips.
 */
export function dragPosition(
  out: Vector3,
  movable: Movable,
  { x, y }: { x: number; y: number },
  from: Vector3,
  lift: number,
  camera: Camera,
  size: Size,
) {
  const half = SIZE[movable][1] / 2;
  const ray = rayThrough(x, y, camera, size);
  camera.getWorldDirection(facing);
  const at = (through: Vector3, target: Vector3) => {
    const hit = ray.intersectPlane(plane.setFromNormalAndCoplanarPoint(facing, through), target);
    // Low on the screen the floor comes first.
    if (!hit || hit.y < half) ray.intersectPlane(plane.set(UP, -half), target);
  };
  at(FRONT, out);
  if (lift < 1) {
    at(a.copy(from).setY(from.y + half), deep);
    out.lerpVectors(deep, out, lift);
  }
  out.y -= half;
}
const UP = new Vector3(0, 1, 0);

const spotPoint = new Vector3();
/** The spot whose slot for this object is nearest to a canvas point, or null. The current one is a little sticky. */
export function nearestSpot(
  movable: Movable,
  x: number,
  y: number,
  camera: Camera,
  size: Size,
  current: Spot | null,
): Spot | null {
  let best: Spot | null = null;
  let bestDistance = 1;
  for (const spot of SPOTS) {
    // Aim at the middle of the object standing there, not at the floor beneath it.
    spotPoint.set(...placePosition(movable, spot)).y += SIZE[movable][1] / 2;
    const p = toScreen(spotPoint, camera, size);
    const radius = Math.max(44, 0.46 * pixelsPerMetre(spotPoint, camera, size));
    const d = (Math.hypot(p.x - x, p.y - y) / radius) * (sameSpot(spot, current) ? 0.8 : 1);
    if (d < bestDistance) {
      bestDistance = d;
      best = spot;
    }
  }
  return best;
}

/** Where an object enters or leaves a spot without passing through the furniture. */
function gateway(movable: Movable, spot: Spot | null): Vector3 {
  const [x, y, z] = placePosition(movable, spot);
  if (!spot) return new Vector3(x, y + 0.2, z);
  const front = ANCHOR_POSITION[spot.anchor][2] + SIZE[spot.anchor][2] / 2;
  if (spot.prep === 'under') return new Vector3(x, 0.03, front + 0.25);
  if (spot.prep === 'next to') {
    const outward = Math.sign(x - ANCHOR_POSITION[spot.anchor][0]) * 0.15;
    return new Vector3(x + outward, 0.42, Math.max(z + 0.3, front + 0.1));
  }
  if (spot.prep === 'in') return new Vector3(x, SIZE.box[1] + 0.25, z);
  return new Vector3(x, y + 0.3, z + 0.12);
}

/** `leaving` is undefined when the object starts in mid-air (released or interrupted). */
export function travelPath(movable: Movable, start: Vector3, leaving: Spot | null | undefined, to: Spot | null) {
  const end = new Vector3(...placePosition(movable, to));
  const enter = gateway(movable, to);
  const points = [start.clone()];
  if (leaving !== undefined) {
    const exit = gateway(movable, leaving);
    // Cross the room in front of the furniture.
    const middles = [0.2, 0.8].map((t) => {
      const middle = exit.clone().lerp(enter, t);
      middle.y = Math.max(exit.y, enter.y) + 0.1;
      middle.z = Math.max(middle.z, 1.45);
      return middle;
    });
    points.push(exit, ...middles);
  }
  points.push(enter, end);
  return new CatmullRomCurve3(points, false, 'centripetal');
}
