/** Where things are. Metres, Y up, floor at y=0, camera looks from +Z. */
import { MOVABLES, type Anchor, type Movable, type Spot } from './words';

export type Vec3 = [number, number, number];

/** Origins of the furniture. Every model's origin is at the centre of its base. */
export const ANCHOR_POSITION: Record<Anchor, Vec3> = {
  box: [-0.85, 0, 0.75],
  table: [0, 0, -0.85],
  chair: [0.92, 0, 0.7],
};

/** Overall model sizes: width (x), height (y), depth (z). */
export const SIZE = {
  box: [0.9, 0.3, 0.7],
  table: [1.3, 0.75, 0.8],
  chair: [0.85, 1.1, 0.7],
  cat: [0.24, 0.38, 0.28],
  ball: [0.24, 0.24, 0.24],
  cup: [0.26, 0.2, 0.2],
} as const;
export const CHAIR_SEAT_HEIGHT = 0.5;
export const BOX_FLOOR = 0.03;

const HOME: Record<Movable, Vec3> = { cat: [-0.27, 0, 1.55], ball: [0.07, 0, 1.6], cup: [0.41, 0, 1.55] };

/** Centre of a spot and the direction its three slots spread in. */
function spotBase({ prep, anchor }: Spot): { center: Vec3; axis: 'x' | 'z'; gap: number } {
  const [x, , z] = ANCHOR_POSITION[anchor];
  const [w, h] = SIZE[anchor];
  if (prep === 'in') return { center: [x, BOX_FLOOR, z], axis: 'x', gap: 0.27 };
  if (prep === 'on') {
    const y = anchor === 'chair' ? CHAIR_SEAT_HEIGHT : h;
    return { center: [x, y, z + 0.08], axis: 'x', gap: anchor === 'chair' ? 0.26 : 0.36 };
  }
  if (prep === 'under') return { center: [x, 0, z + 0.12], axis: 'x', gap: anchor === 'chair' ? 0.25 : 0.34 };
  const side = anchor === 'chair' ? 1 : -1;
  return { center: [x + side * (w / 2 + 0.22), 0, z + 0.05], axis: 'z', gap: 0.3 };
}

export const spotCenter = (spot: Spot): Vec3 => spotBase(spot).center;

/** Each movable owns one of three slots per spot, so objects never overlap. */
export function placePosition(movable: Movable, spot: Spot | null): Vec3 {
  if (!spot) return HOME[movable];
  const { center, axis, gap } = spotBase(spot);
  // Front to back, the tall cat stands behind the ball and cup so it hides neither.
  const order = axis === 'x' ? [0, 1, -1] : [-1, 0, 1];
  const offset = (order[MOVABLES.indexOf(movable)] ?? 0) * gap;
  return axis === 'x' ? [center[0] + offset, center[1], center[2]] : [center[0], center[1], center[2] + offset];
}
