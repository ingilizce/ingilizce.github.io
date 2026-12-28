import { MathUtils, Matrix4, Quaternion, Vector3, type Object3D } from 'three';

/** Everything mood changes in a body and face. Angles in radians, lengths in metres. */
type Pose = {
  /** Forward (+) or back (-) from the hips. */
  lean: number;
  /** Sideways tilt of the body. */
  tilt: number;
  shoulders: number;
  headPitch: number;
  headRoll: number;
  /** 0 open, 1 closed. */
  lidTop: number;
  lidLow: number;
  /** Above 0 the inner corners go down: stern. Below 0 they go up: warm. */
  slant: number;
  brow: number;
  /** One arm across, the other hand at the chin, one brow up. */
  doubt: number;
  /** Both arms folded. */
  fold: number;
  /** Wrists on the table: apart from the middle, and forward from the seat. */
  handX: number;
  handZ: number;
  /** 1 points the fingers at each other, 0 straight ahead. */
  fingersIn: number;
  /** One palm turned up towards you. */
  offer: number;
};
const FIELDS = [
  'lean', 'tilt', 'shoulders', 'headPitch', 'headRoll', 'lidTop', 'lidLow', 'slant', 'brow', 'doubt', 'fold',
  'handX', 'handZ', 'fingersIn', 'offer',
] as const satisfies (keyof Pose)[];

/** Moods -2 to 2. A mood that is changing passes through the ones between. */
const POSES: Pose[] = [
  { lean: -0.17, tilt: 0.03, shoulders: 0.012, headPitch: 0.1, headRoll: 0.04, lidTop: 0.52, lidLow: 0.24, slant: 0.5, brow: -0.0095, doubt: 0, fold: 1, handX: 0.1, handZ: 0.28, fingersIn: 1, offer: 0 },
  { lean: -0.08, tilt: -0.05, shoulders: 0.004, headPitch: 0.03, headRoll: -0.13, lidTop: 0.42, lidLow: 0.14, slant: 0.12, brow: 0, doubt: 1, fold: 0, handX: 0.14, handZ: 0.29, fingersIn: 0.9, offer: 0 },
  { lean: 0.02, tilt: 0, shoulders: 0, headPitch: 0, headRoll: 0, lidTop: 0.28, lidLow: 0, slant: 0, brow: 0, doubt: 0, fold: 0, handX: 0.115, handZ: 0.33, fingersIn: 0.85, offer: 0 },
  { lean: 0.11, tilt: 0.02, shoulders: -0.004, headPitch: -0.03, headRoll: 0.09, lidTop: 0.22, lidLow: 0.22, slant: -0.14, brow: 0.005, doubt: 0, fold: 0, handX: 0.105, handZ: 0.4, fingersIn: 0.95, offer: 0 },
  { lean: 0.2, tilt: 0.04, shoulders: 0.012, headPitch: -0.07, headRoll: 0.15, lidTop: 0.16, lidLow: 0.44, slant: -0.24, brow: 0.013, doubt: 0, fold: 0, handX: 0.14, handZ: 0.42, fingersIn: 0.3, offer: 1 },
];

/** Writes the pose for a mood between -2 and 2 into `out`. */
export function poseAt(mood: number, out: Pose) {
  const at = MathUtils.clamp(mood + 2, 0, 4);
  const low = Math.min(Math.floor(at), 3);
  for (const field of FIELDS) out[field] = MathUtils.lerp(POSES[low][field], POSES[low + 1][field], at - low);
  return out;
}
export const newPose = (): Pose => ({ ...POSES[2] });

/** How strongly each mouth shape shows. */
export const mouthAt = (mood: number) => {
  const near = (centre: number) => Math.max(0, 1 - Math.abs(MathUtils.clamp(mood, -2, 2) - centre));
  return { grin: near(2), smile: near(1), flat: near(-1), frown: near(-2) };
};

const DOWN = new Vector3(0, -1, 0);
const toTarget = new Vector3();
const bend = new Vector3();
const elbow = new Vector3();
const along = new Vector3();

/** Bends a two-part arm so that it reaches from `shoulder` to `wrist`; the elbow points towards `pole`. */
export function reach(upper: Object3D, fore: Object3D, hand: Object3D, shoulder: Vector3, wrist: Vector3, pole: Vector3, a: number, b: number) {
  toTarget.subVectors(wrist, shoulder);
  const distance = MathUtils.clamp(toTarget.length(), 0.05, (a + b) * 0.998);
  toTarget.normalize();
  const reachAlong = (a * a - b * b + distance * distance) / (2 * distance);
  bend.copy(pole).addScaledVector(toTarget, -pole.dot(toTarget)).normalize();
  elbow
    .copy(shoulder)
    .addScaledVector(toTarget, reachAlong)
    .addScaledVector(bend, Math.sqrt(Math.max(0, a * a - reachAlong * reachAlong)));
  upper.position.copy(shoulder);
  upper.quaternion.setFromUnitVectors(DOWN, along.subVectors(elbow, shoulder).normalize());
  fore.position.copy(elbow);
  hand.position.copy(shoulder).addScaledVector(toTarget, distance);
  fore.quaternion.setFromUnitVectors(DOWN, along.subVectors(hand.position, elbow).normalize());
}

const x = new Vector3();
const y = new Vector3();
const z = new Vector3();
const basis = new Matrix4();

/** Turns a hand so that its fingers point along `fingers` and its palm faces `palm`. */
export function aimHand(out: Quaternion, fingers: Vector3, palm: Vector3) {
  y.copy(fingers).normalize().negate();
  z.copy(palm).addScaledVector(y, -palm.dot(y)).normalize();
  x.crossVectors(y, z);
  return out.setFromRotationMatrix(basis.makeBasis(x, y, z));
}
