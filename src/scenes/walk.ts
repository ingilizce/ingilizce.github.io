/** Where one can walk on the island. Pure numbers from forest.json: no three.js, no physics engine. */
import forest from './forest.json';
import { bushBlocks } from './hideouts';
import { railBlocks } from './rail';

export type Point = { x: number; z: number };

const { half, cells, heights, dock, bridge } = forest;
/** Where each neighbour stands and how much room they take, by animal. They are solid like a tree, but they can walk away: see beside.ts. */
export type Body = Point & { r: number };
const HOME_ROOM = 0.35;
export const bodies: Record<string, Body> = Object.fromEntries(Object.entries(forest.folk).map(([animal, [x, z]]) => [animal, { x, z, r: HOME_ROOM }]));
const isFolk = ([x, z]: number[]) => Object.values(forest.folk).some(([a, b]) => a === x && b === z);
const blocks = [...forest.blocks.filter((block) => !isFolk(block)), ...bushBlocks, ...railBlocks];
const STEP = (2 * half) / cells;
const ROW = cells + 1;

/** Room a walker needs, the lowest dry ground, and the highest step. */
const BODY = 0.2;
const DRY = 0.07;
const CLIMB = 0.3;

/** Height of the bare ground, on the same two triangles per cell as the model. */
export function groundAt(x: number, z: number) {
  const u = Math.min(Math.max((x + half) / STEP, 0), cells - 1e-6);
  const v = Math.min(Math.max((z + half) / STEP, 0), cells - 1e-6);
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [a, b] = [u - i, v - j];
  const at = (di: number, dj: number) => heights[(j + dj) * ROW + i + di] / 100;
  // The model runs from south to north, so its cells are cut from south-west to north-east.
  return a + b > 1
    ? at(1, 1) + (at(0, 1) - at(1, 1)) * (1 - a) + (at(1, 0) - at(1, 1)) * (1 - b)
    : at(0, 0) + (at(1, 0) - at(0, 0)) * a + (at(0, 1) - at(0, 0)) * b;
}

const bridgeX = bridge.end[0] - bridge.start[0];
const bridgeZ = bridge.end[1] - bridge.start[1];
const bridgeLength = Math.hypot(bridgeX, bridgeZ);

/** Height of the deck or bridge here, or null. The formulas repeat dock() and bridge() in assets/blender/island.py. */
function boardsAt(x: number, z: number): number | null {
  const across = x - dock.x;
  const out = z - dock.z;
  if (Math.abs(across) < 4.4 && out > -1.6) {
    const reach = 3 * Math.sqrt(Math.max(0.05, 1 - (across / 4.7) ** 2)) + 0.5;
    if (out < reach - 0.2) return dock.y;
  }
  const t = ((x - bridge.start[0]) * bridgeX + (z - bridge.start[1]) * bridgeZ) / bridgeLength ** 2;
  const side = ((x - bridge.start[0]) * bridgeZ - (z - bridge.start[1]) * bridgeX) / bridgeLength;
  if (t < 0 || t > 1 || Math.abs(side) > 0.62) return null;
  return bridge.low[0] + (bridge.low[1] - bridge.low[0]) * t + bridge.rise * Math.sin(Math.PI * t);
}

export const heightAt = (x: number, z: number) => Math.max(boardsAt(x, z) ?? -Infinity, groundAt(x, z));

/** On the deck or the bridge, not on grass. */
export const isOnBoards = (x: number, z: number) => (boardsAt(x, z) ?? -Infinity) >= groundAt(x, z);

/** Metres from where the water is no longer heard. */
const EARSHOT = 9;
const AROUND = Array.from({ length: 12 }, (_, i) => [Math.cos((i * Math.PI) / 6), Math.sin((i * Math.PI) / 6)]);

/** How near the water is: 1 over it, 0 out of earshot. */
export function waterNear(x: number, z: number) {
  for (let far = 0; far < EARSHOT; far += 0.75)
    if (AROUND.some(([dx, dz]) => groundAt(x + dx * far, z + dz * far) < 0)) return 1 - far / EARSHOT;
  return 0;
}

const isFree = (x: number, z: number) =>
  heightAt(x, z) > DRY && !blocks.some(([bx, bz, r]) => (x - bx) ** 2 + (z - bz) ** 2 < (r + BODY) ** 2);

/** Into somebody, that is. Away from them always works, also when they have come too close. */
const bumps = (from: Point, x: number, z: number, self?: Body) => {
  for (const animal in bodies) {
    const body = bodies[animal];
    const far = Math.hypot(x - body.x, z - body.z);
    if (body !== self && far < body.r + BODY && far <= Math.hypot(from.x - body.x, from.z - body.z)) return true;
  }
  return false;
};

/** `self` is the neighbour who walks; without it, it is you. */
export const canStep = (from: Point, x: number, z: number, self?: Body) =>
  isFree(x, z) && !bumps(from, x, z, self) && Math.abs(heightAt(x, z) - heightAt(from.x, from.z)) < CLIMB;

/** Moves `at` by (dx, dz), sliding along whatever is in the way. Returns how far it came. */
export function move(at: Point, dx: number, dz: number, self?: Body) {
  const length = Math.hypot(dx, dz);
  if (length === 0) return 0;
  // Small steps, so that a slow frame cannot jump over a fence.
  const parts = Math.ceil(length / 0.12);
  const { x, z } = at;
  for (let i = 0; i < parts; i++) {
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.35, -1.35]) {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      const share = c / parts;
      const nextX = at.x + (dx * c - dz * s) * share;
      const nextZ = at.z + (dx * s + dz * c) * share;
      if (!canStep(at, nextX, nextZ, self)) continue;
      at.x = nextX;
      at.z = nextZ;
      break;
    }
  }
  return Math.hypot(at.x - x, at.z - z);
}

/** Where a ray from the camera meets the island, or null. */
export function rayToGround(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number): Point | null {
  for (let t = 0.5; t < 60; t += 0.15) {
    const [x, y, z] = [ox + dx * t, oy + dy * t, oz + dz * t];
    if (Math.abs(x) > half || Math.abs(z) > half) return null;
    const ground = heightAt(x, z);
    if (y <= Math.max(ground, 0)) return { x, z };
  }
  return null;
}

/** Whether one can walk straight from a to b. */
export function isClear(a: Point, b: Point, self?: Body) {
  const parts = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.1);
  let here = a;
  for (let i = 1; i <= parts; i++) {
    const next = { x: a.x + ((b.x - a.x) * i) / parts, z: a.z + ((b.z - a.z) * i) / parts };
    if (!canStep(here, next.x, next.z, self)) return false;
    here = next;
  }
  return true;
}

/** The way from `from` to `to` around everything solid, as points to walk through; empty if there is none. */
export function findPath(from: Point, to: Point, self?: Body): Point[] {
  const GRID = 0.4;
  const n = Math.ceil((2 * half) / GRID);
  const cell = (v: number) => Math.min(n - 1, Math.max(0, Math.round((v + half) / GRID)));
  const point = (key: number): Point => ({ x: (key % n) * GRID - half, z: Math.floor(key / n) * GRID - half });
  const start = cell(from.z) * n + cell(from.x);
  const cameFrom = new Map([[start, -1]]);
  let best = start;
  let bestDistance = Infinity;
  const queue = [start];
  for (let q = 0; q < queue.length; q++) {
    const key = queue[q];
    const here = point(key);
    const distance = Math.hypot(here.x - to.x, here.z - to.z);
    if (distance < bestDistance) [best, bestDistance] = [key, distance];
    if (distance < GRID) break;
    for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const [column, row] = [(key % n) + i, Math.floor(key / n) + j];
      const next = row * n + column;
      if (column < 0 || row < 0 || column >= n || row >= n || cameFrom.has(next)) continue;
      const there = point(next);
      // The first cell may lie inside something the walker only brushes against.
      if (key === start ? !canStep(from, there.x, there.z, self) : !isClear(here, there, self)) continue;
      cameFrom.set(next, key);
      queue.push(next);
    }
  }
  const path: Point[] = [];
  for (let key = best; key !== start && key >= 0; key = cameFrom.get(key)!) path.unshift(point(key));
  // Keep only the points where the way turns.
  const turns: Point[] = [];
  for (let i = 0, here = from; i < path.length; ) {
    let far = path.length - 1;
    while (far > i && !isClear(here, path[far], self)) far--;
    turns.push((here = path[far]));
    i = far + 1;
  }
  return turns;
}
