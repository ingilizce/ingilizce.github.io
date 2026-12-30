/** Where the rope with your promises hangs: on the far side of the table, as you come from the dock. No three.js. */
import type { Point } from './walk';

/** The two posts. */
export const RAIL: [Point, Point] = [
  { x: -12.1, z: 2.3 },
  { x: -11.3, z: 3.8 },
];
/** Metres above the ground: the posts, and where the rope is tied to them. */
export const POST = { high: 0.95, rope: 0.85, thick: 0.05 };
export const SAG = 0.1;

const [from, to] = RAIL;
/** A point between the posts: 0 at the first, 1 at the second. */
export const alongRail = (t: number): Point => ({ x: from.x + (to.x - from.x) * t, z: from.z + (to.z - from.z) * t });

const BLOCKS = 5;
/** What one cannot walk through: x, z and radius, like the blocks of the forest. Nobody ducks under a rope of promises. */
export const railBlocks = Array.from({ length: BLOCKS }, (_, i) => {
  const { x, z } = alongRail(i / (BLOCKS - 1));
  return [x, z, 0.12];
});
