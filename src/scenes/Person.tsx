import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { animate, motionValue, type MotionValue } from 'motion';
import { useMemo, useState } from 'react';
import { MathUtils, Mesh, Quaternion, Vector3, type Object3D } from 'three';
import type { Feedback } from '../game/types';
import { useGame } from '../stores/game';
import { moodOf, partner, type Seat } from './director';
import { aimHand, mouthAt, newPose, poseAt, reach } from './rig';
import { wake, type Live } from './live';
import { soften } from './soften';

const url = (seat: Seat) => `/models/colleague-${seat}.glb`;

/** Which way each person leans and which hand talks: 1 is the person's own left. */
const HABITS: Record<Seat, { side: 1 | -1; pace: number; depth: number }> = {
  left: { side: -1, pace: 1.1, depth: 0 },
  middle: { side: 1, pace: 0.85, depth: 0.045 },
  right: { side: 1, pace: 1, depth: 0 },
};
const TABLE = 0.765;

const PARTS = [
  'torso', 'head', 'mouth', 'eyeL', 'eyeR', 'lidTopL', 'lidTopR', 'lidLowL', 'lidLowR', 'browL', 'browR',
  'upperArmL', 'upperArmR', 'foreArmL', 'foreArmR', 'handL', 'handR',
] as const;
type Parts = Record<(typeof PARTS)[number], Object3D>;

function readRig(scene: Object3D) {
  const parts = Object.fromEntries(PARTS.map((name) => [name, scene.getObjectByName(name)!])) as Parts;
  soften(scene);
  scene.traverse((o) => {
    if (o instanceof Mesh) o.castShadow = o.receiveShadow = true;
  });
  parts.head.rotation.order = 'YXZ';
  for (const name of ['lidTopL', 'lidTopR', 'lidLowL', 'lidLowR'] as const) parts[name].rotation.order = 'ZXY';
  // Too small for the shadow map: it would only leave spots on the teeth.
  parts.mouth.castShadow = parts.mouth.receiveShadow = false;
  return {
    parts,
    mouth: parts.mouth as Mesh,
    hip: parts.torso.position.clone(),
    neck: parts.head.position.clone(),
    shoulder: parts.upperArmL.position.clone(),
    brow: parts.browL.position.clone(),
    upper: parts.upperArmL.position.y - parts.foreArmL.position.y,
    fore: parts.foreArmL.position.y - parts.handL.position.y,
  };
}

/** Models stay cached in the pose they were left in, so each is measured only once, before it first moves. */
const rigs = new WeakMap<Object3D, ReturnType<typeof readRig>>();
function rigOf(scene: Object3D) {
  const rig = rigs.get(scene) ?? readRig(scene);
  rigs.set(scene, rig);
  return rig;
}

const SOFT = { type: 'spring', stiffness: 70, damping: 15 } as const;
/** Loose enough to overshoot: a change of mood should be felt. */
const LIVELY = { type: 'spring', stiffness: 110, damping: 10 } as const;
const JOLT = { type: 'spring', stiffness: 130, damping: 11, velocity: 11 } as const;

const target = new Vector3();
const shoulder = new Vector3();
const wrist = new Vector3();
const point = new Vector3();
const pole = new Vector3();
const fingers = new Vector3();
const palm = new Vector3();
const turn = new Quaternion();

export function Person({ seat, live }: { seat: Seat; live: Live }) {
  const { scene } = useGLTF(url(seat), false, true);
  const rig = useMemo(() => rigOf(scene), [scene]);
  const habit = HABITS[seat];
  const [me] = useState(() => ({
    pose: newPose(),
    face: newPose(),
    feedback: null as Feedback | null,
    goal: new Map<MotionValue<number>, number>(),
    mood: motionValue(0),
    hint: motionValue(0),
    /** A short lift or recoil when you have answered. */
    jolt: motionValue(0),
    yaw: motionValue(0),
    pitch: motionValue(0),
    /** 1 while this is the person you are dealing with. */
    engaged: motionValue(0),
    talking: motionValue(0),
    blinkAt: 1 + Math.random() * 3,
  }));

  useFrame(() => {
    const { now, still } = live;
    const s = useGame.getState();
    const { parts } = rig;

    const go = (value: MotionValue<number>, goal: number, spring: typeof SOFT | typeof LIVELY = SOFT) => {
      const before = me.goal.get(value);
      if (before !== undefined && Math.abs(before - goal) < 0.002) return;
      me.goal.set(value, goal);
      wake(live);
      if (still || before === undefined) value.jump(goal);
      else animate(value, goal, spring);
    };

    // Mood
    const { mood, hint } = moodOf(s, seat);
    if (s.feedback !== me.feedback) {
      me.feedback = s.feedback;
      if (s.feedback?.reaction && partner(s) === seat && !still) {
        animate(me.jolt, 0, { ...JOLT, velocity: s.feedback.correct ? JOLT.velocity : -JOLT.velocity });
      }
    }
    go(me.mood, mood, s.feedback ? LIVELY : SOFT);
    go(me.hint, hint);
    const jolt = me.jolt.get();
    const pose = poseAt(me.mood.get(), me.pose);
    const faceMood = me.mood.get() + me.hint.get();
    const face = poseAt(faceMood, me.face);
    const mouth = mouthAt(faceMood);

    // Attention
    const speaks = live.talking === seat;
    go(me.engaged, partner(s) === seat ? 1 : 0);
    go(me.talking, speaks && !still ? 1 : 0);
    const engaged = me.engaged.get();
    const talk = me.talking.get();
    lookTarget(target, s.screen, s.ending, seat, live);
    live.heads[seat].set(rig.neck.x, rig.hip.y + rig.neck.y + 0.12, rig.neck.z);
    scene.parent!.worldToLocal(target).sub(live.heads[seat]);
    scene.parent!.localToWorld(live.heads[seat]);
    const yaw = Math.atan2(target.x, target.z);
    const pitch = -Math.atan2(target.y, Math.hypot(target.x, target.z));
    go(me.yaw, MathUtils.clamp(yaw * 0.86, -0.92, 0.92));
    go(me.pitch, pitch * 0.8);

    // Small life
    const t = now * habit.pace;
    const breath = still ? 0 : Math.sin(t * 1.5 + habit.side + habit.depth * 40);
    const syllable = talk * (0.5 + 0.5 * Math.sin(t * 17)) * (0.62 + 0.38 * Math.sin(t * 5.3 + 1));
    const stress = talk * Math.sin(t * 4.1) * (0.6 + 0.4 * Math.sin(t * 1.7));
    const drift = still ? 0 : Math.sin(t * 0.37 + habit.pace * 9) * 0.02;

    // Body
    const lean = pose.lean + engaged * 0.05 + talk * 0.05 + stress * 0.02 + jolt * 0.13 + breath * 0.004;
    const tilt = pose.tilt * habit.side + drift * 0.4;
    parts.torso.rotation.set(lean, me.yaw.get() * 0.16, tilt);
    parts.torso.position.y = rig.hip.y + Math.abs(jolt) * 0.018 + breath * 0.0012;
    parts.head.rotation.set(
      me.pitch.get() + pose.headPitch - lean * 0.85 - jolt * 0.14 + stress * 0.07 - breath * 0.004,
      me.yaw.get() * 0.84 + drift + talk * Math.sin(t * 2.3) * 0.05,
      pose.headRoll * habit.side - tilt + stress * 0.03,
    );

    // Face
    const blink = blinkNow(me, now, still);
    if (blink > 0) live.blinking = true;
    const wide = Math.min(1, Math.abs(jolt) * 1.6);
    const eyeYaw = MathUtils.clamp(yaw - me.yaw.get(), -0.42, 0.42);
    const eyePitch = MathUtils.clamp(pitch - me.pitch.get() - pose.headPitch * 0.8, -0.25, 0.3);
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      const doubt = face.doubt * side * habit.side;
      parts[`eye${end}`].rotation.set(eyePitch, eyeYaw, 0);
      const top = Math.max(blink, face.lidTop - doubt * 0.1 - wide * 0.25);
      parts[`lidTop${end}`].rotation.set(MathUtils.lerp(-0.72, 0.22, top) + eyePitch * 0.5, 0, side * face.slant * 0.8);
      parts[`lidLow${end}`].rotation.set(MathUtils.lerp(0.78, 0.02, Math.max(blink * 0.4, face.lidLow)), 0, side * face.slant * -0.2);
      const lift = face.brow + doubt * 0.0075 + wide * 0.008 + Math.max(0, stress) * 0.004;
      const brow = parts[`brow${end}`];
      brow.position.set(side * (rig.brow.x - Math.max(0, face.slant) * 0.006), rig.brow.y + lift, rig.brow.z - Math.max(0, lift) * 0.45);
      brow.rotation.z = side * (face.slant * 0.95 - doubt * 0.16);
    }
    const shape = rig.mouth.morphTargetDictionary!;
    const weight = rig.mouth.morphTargetInfluences!;
    weight[shape.grin] = mouth.grin * (1 - syllable * 0.4);
    weight[shape.smile] = mouth.smile;
    weight[shape.flat] = mouth.flat;
    weight[shape.frown] = mouth.frown;
    weight[shape.open] = syllable * (1 - mouth.grin * 0.5) + (jolt < 0 ? -jolt * 0.35 : 0);

    // Arms
    parts.torso.updateMatrix();
    parts.head.updateMatrix();
    const inTorso = (v: Vector3) => {
      v.y -= rig.hip.y;
      return v.applyMatrix4(parts.torso.matrix);
    };
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      const { x, y, z } = rig.shoulder;
      inTorso(shoulder.set(side * x, y + pose.shoulders + Math.max(0, -jolt) * 0.02 + breath * 0.0015, z));
      const leads = side === habit.side;
      const folds = Math.max(pose.fold, leads ? 0 : pose.doubt);
      const thinks = leads ? pose.doubt : 0;
      const offers = leads ? pose.offer : 0;
      const talks = talk * (leads ? 1 : 0.28) * (1 - folds * 0.6);
      const hand = parts[`hand${end}`];

      wrist.set(side * (pose.handX + offers * 0.07), TABLE + offers * 0.07, pose.handZ + habit.depth);
      aimHand(hand.quaternion, fingers.set(-side * pose.fingersIn, 0, 1), palm.set(0, -1, 0));
      const blend = (amount: number) => {
        wrist.lerp(point, amount);
        hand.quaternion.slerp(turn, amount);
      };
      aimHand(turn, fingers.set(side * 0.35, 0.25, 1), palm.set(-side * 0.5, 1, 0));
      hand.quaternion.slerp(turn, offers);

      // The leading arm lies on top; the other hand disappears under it.
      if (leads) inTorso(point.set(-side * x * 0.78, y - 0.15, 0.175 + habit.depth));
      else inTorso(point.set(-side * x * 0.7, y - 0.225, 0.14 + habit.depth));
      aimHand(turn, fingers.set(-side * 0.35, 0.12, -1), palm.set(-side * (leads ? -1 : 1), 0, -0.2));
      blend(folds);
      point.set(side * 0.05, -0.088, 0.128 + habit.depth * 0.3).applyMatrix4(parts.head.matrix).applyMatrix4(parts.torso.matrix);
      aimHand(turn, fingers.set(-side * 0.28, 1, -0.05), palm.set(-side * 0.55, 0, -1));
      blend(thinks);
      point.set(side * (x + 0.05 + stress * 0.03), 0.95 + stress * 0.035, 0.37 + habit.depth + Math.sin(t * 2.7) * 0.02);
      aimHand(turn, fingers.set(-side * 0.25, 0.5, 0.8), palm.set(-side * 0.75, 0.6, 0));
      blend(talks);

      wrist.y += Math.abs(jolt) * 0.03;
      const tucked = Math.max(folds, thinks);
      pole.set(side * MathUtils.lerp(0.75, 0.4, tucked), -1, MathUtils.lerp(-0.45, 0.1, tucked));
      reach(parts[`upperArm${end}`], parts[`foreArm${end}`], hand, shoulder, wrist, pole, rig.upper, rig.fore);
    }
  });

  return <primitive object={scene} />;
}

/** While planning to meet you they are busy with each other; from the first line on, whoever talks has the room. */
function lookTarget(out: Vector3, screen: string, ending: string | null, seat: Seat, live: Live) {
  const { talking, heads, eye } = live;
  if (screen === 'briefing' || (screen === 'result' && ending === 'bad')) {
    if (seat === 'left') return out.copy(heads.middle);
    if (seat === 'right') return out.set(0.9, 0.75, -0.2);
    return screen === 'briefing' ? out.copy(heads.left) : out.copy(eye);
  }
  if (talking && talking !== 'you' && talking !== seat) return out.copy(heads[talking]);
  return out.copy(eye);
}

const BLINK = 0.17;
function blinkNow(me: { blinkAt: number }, now: number, still: boolean) {
  if (still || now < me.blinkAt) return 0;
  if (now > me.blinkAt + BLINK) {
    me.blinkAt = now + 2.2 + Math.random() * 4;
    return 0;
  }
  return Math.sin((Math.PI * (now - me.blinkAt)) / BLINK) > 0.3 ? 1 : 0.5;
}

(['left', 'middle', 'right'] as const).forEach((seat) => useGLTF.preload(url(seat), false, true));
