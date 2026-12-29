import { MathUtils, Mesh, SkinnedMesh, Sphere, Vector3, type Object3D } from 'three';
import type { Animal } from '../game/schema';
import { reach } from './rig';
import { paintScene } from './shaders/paint';

export const modelUrl = (animal: Animal) => `/models/${animal}.glb`;

/** What the models do not say: size, how far the ears spread, and how deep the belly is. */
export const BUILD: Record<Animal, { scale: number; ears: number; belly: number }> = {
  rabbit: { scale: 1, ears: 0.16, belly: 0.13 },
  fox: { scale: 1.02, ears: 0.24, belly: 0.13 },
  bear: { scale: 1.16, ears: 0.1, belly: 0.17 },
  squirrel: { scale: 0.96, ears: 0.18, belly: 0.13 },
  badger: { scale: 1.05, ears: 0.12, belly: 0.145 },
  frog: { scale: 0.95, ears: 0, belly: 0.145 },
  hedgehog: { scale: 0.88, ears: 0.3, belly: 0.15 },
};

const PARTS = [
  'torso', 'chest', 'head', 'mouth', 'eyeL', 'eyeR', 'browL', 'browR',
  'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR',
  'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'toeL', 'toeR',
] as const;
type Parts = Record<(typeof PARTS)[number], Object3D>;

function readRig(scene: Object3D) {
  const parts = Object.fromEntries(PARTS.map((name) => [name, scene.getObjectByName(name)!])) as Parts;
  paintScene(scene);
  // Too small for the shadow map: they would only leave spots on the face.
  for (const name of ['mouth', 'eyeL', 'eyeR', 'browL', 'browR'] as const) parts[name].castShadow = parts[name].receiveShadow = false;
  parts.head.rotation.order = 'YXZ';
  parts.chest.updateMatrix();
  // Generous enough for any pose; by itself three would measure only the first one.
  for (const o of scene.getObjectsByProperty('isSkinnedMesh', true)) (o as SkinnedMesh).boundingSphere = new Sphere(new Vector3(0, 0.65, 0), 1.1);
  const at = (name: keyof Parts) => parts[name].position.clone();
  return {
    parts,
    /** Not every animal has them. */
    ears: [scene.getObjectByName('earL'), scene.getObjectByName('earR')],
    tail: scene.getObjectByName('tail'),
    earTips: [scene.getObjectByName('earTipL'), scene.getObjectByName('earTipR')],
    tie: scene.getObjectByName('tie'),
    bag: scene.getObjectByName('bag'),
    mouth: parts.mouth as Mesh,
    /** Hips when standing, and everything else measured from the ground in that pose. */
    hip: at('torso'),
    neck: at('head').add(parts.chest.position),
    waist: at('chest'),
    shoulder: at('upperArmL'),
    leg: at('thighL'),
    eye: at('eyeL'),
    brow: at('browL'),
    upperArm: parts.upperArmL.position.y - parts.foreArmL.position.y,
    foreArm: parts.foreArmL.position.y - parts.handL.position.y,
    thigh: parts.thighL.position.y - parts.shinL.position.y,
    shin: parts.shinL.position.y - parts.footL.position.y,
    /** From the ankle to the ball of the foot, where the toes bend. */
    ball: at('toeL'),
  };
}
export type Rig = ReturnType<typeof readRig>;

/** Models stay cached in the pose they were left in, so each is measured only once, before it first moves. */
const rigs = new WeakMap<Object3D, Rig>();
export function rigOf(scene: Object3D) {
  const rig = rigs.get(scene) ?? readRig(scene);
  rigs.set(scene, rig);
  return rig;
}

export type Face = {
  /** 0 open, 1 closed. */
  lid: number;
  /** Above 0 the inner corners of the brows go down: stern. */
  slant: number;
  /** Brows up, in metres. */
  lift: number;
  /** One brow up, on the side of `lead`. */
  doubt?: number;
  lead?: 1 | -1;
  /** Where the eyes turn beyond the head, in radians. */
  eyeYaw?: number;
  eyePitch?: number;
  mouth: Partial<Record<'smile' | 'grin' | 'flat' | 'frown' | 'open', number>>;
};
const MOUTHS = ['smile', 'grin', 'flat', 'frown', 'open'] as const;

/** The open mouth waits inside the head and only comes out near the end of its shape, so talking plays around that end. */
const showOpen = (open: number) => MathUtils.smoothstep(open, 0, 0.12) * MathUtils.lerp(0.92, 1.2, Math.min(1, open));

export function setFace(rig: Rig, face: Face) {
  const { parts } = rig;
  for (const side of [1, -1] as const) {
    const end = side === 1 ? 'L' : 'R';
    const eye = parts[`eye${end}`];
    eye.position.set(side * rig.eye.x + (face.eyeYaw ?? 0) * 0.02, rig.eye.y - (face.eyePitch ?? 0) * 0.02, rig.eye.z);
    eye.scale.y = Math.max(0.09, 1 - face.lid);
    const doubt = (face.doubt ?? 0) * side * (face.lead ?? 1);
    const brow = parts[`brow${end}`];
    brow.position.set(side * (rig.brow.x - Math.max(0, face.slant) * 0.012), rig.brow.y + face.lift - Math.max(0, face.slant) * 0.014 + doubt * 0.012, rig.brow.z + 0.003);
    brow.rotation.z = side * (face.slant * 0.9 - doubt * 0.16);
  }
  const index = rig.mouth.morphTargetDictionary!;
  for (const name of MOUTHS) rig.mouth.morphTargetInfluences![index[name]] = face.mouth[name] ?? 0;
  rig.mouth.morphTargetInfluences![index.open] = showOpen(face.mouth.open ?? 0);
}

/** Ears: `back` 1 lies flat, below 0 stands tall; `sway` moves them one after the other. */
export function setEars(rig: Rig, animal: Animal, back: number, sway = 0) {
  rig.ears.forEach((ear, i) => {
    const side = i === 0 ? 1 : -1;
    ear?.rotation.set(-back * 0.75 + sway * (1 + side * 0.35), 0, -side * (BUILD[animal].ears + Math.max(0, back) * 0.55));
  });
}

const goal = new Vector3();
const root = new Vector3();
const KNEE = new Vector3(0, 0.1, 1);

/** The ankle of a foot that stands flat. */
export const ANKLE = 0.032;

/** One leg from the hip, which follows the body, to an ankle position measured from the ground. `side` 1 is the left. */
export function setLeg(rig: Rig, side: 1 | -1, x: number, y: number, z: number, pitch = 0, toes = 0, pole = KNEE) {
  const end = side === 1 ? 'L' : 'R';
  const { torso, [`thigh${end}` as const]: thigh, [`shin${end}` as const]: shin, [`foot${end}` as const]: foot, [`toe${end}` as const]: toe } = rig.parts;
  torso.updateMatrix();
  root.set(side * rig.leg.x, rig.leg.y - rig.hip.y, 0).applyMatrix4(torso.matrix);
  goal.set(side * x, y, z);
  reach(thigh, shin, foot, root, goal, pole, rig.thigh, rig.shin);
  foot.rotation.set(pitch, side * 0.12, 0);
  toe.rotation.x = toes;
}

export function sitLegs(rig: Rig, hipY: number, swing = 0) {
  for (const side of [1, -1] as const) setLeg(rig, side, rig.leg.x * 1.25, Math.max(0.035, hipY - 0.17), 0.15 + side * swing, -0.1);
}

const BLINK = 0.17;
/** 0 open to 1 closed; keeps its own time in `me.blinkAt`. */
export function blinkNow(me: { blinkAt: number }, now: number, still: boolean) {
  if (still || now < me.blinkAt) return 0;
  if (now > me.blinkAt + BLINK) {
    me.blinkAt = now + 2.2 + Math.random() * 4;
    return 0;
  }
  return Math.sin((Math.PI * (now - me.blinkAt)) / BLINK);
}

/** How far the mouth is open while talking, from 0 to 1. */
export const syllableAt = (t: number) => (0.5 + 0.5 * Math.sin(t * 17)) * (0.62 + 0.38 * Math.sin(t * 5.3 + 1));

export const clampTurn = (angle: number, limit: number) => MathUtils.clamp(angle, -limit, limit);
