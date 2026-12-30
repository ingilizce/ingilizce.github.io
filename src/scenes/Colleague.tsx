import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { animate, motionValue, type MotionValue } from 'motion';
import { useMemo, useState } from 'react';
import { MathUtils, Quaternion, Vector3 } from 'three';
import type { Animal } from '../game/schema';
import { isPleased } from '../game/dream';
import { floorGaze } from '../game/floor';
import { lastAnswer } from '../game/repair';
import { useGame } from '../stores/game';
import { messageFeeling } from '../stores/messages';
import { gazeNow, useOverhear } from '../stores/overhear';
import { feelingNow } from '../stores/promises';
import { tableSituation } from '../stores/world';
import { BUILD, blinkNow, clampTurn, modelUrl, rigOf, setEars, setFace, sitLegs } from './body';
import { moodOf, partner, type Seat } from './director';
import forest from './forest.json';
import { mouthNow, wake, type Live } from './live';
import { aimHand, mouthAt, newPose, poseAt, reach } from './rig';

/** Which way each one leans and which hand talks: 1 is their own left. */
const HABITS: Record<Seat, { side: 1 | -1; pace: number }> = {
  left: { side: -1, pace: 1.1 },
  middle: { side: 1, pace: 0.85 },
  right: { side: 1, pace: 1 },
};
const TABLE = 0.535;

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

/** Someone at the table, reacting to you. */
export function Colleague({ seat, animal, live }: { seat: Seat; animal: Animal; live: Live }) {
  const { scene } = useGLTF(modelUrl(animal), false, true);
  const rig = useMemo(() => rigOf(scene), [scene]);
  const habit = HABITS[seat];
  const { id } = tableSituation.cast.find((one) => one.seat === seat)!;
  const { scale, belly } = BUILD[animal];
  const hipY = forest.stool / scale + 0.035;
  const [me] = useState(() => ({
    pose: newPose(),
    face: newPose(),
    answer: null as ReturnType<typeof lastAnswer>,
    goal: new Map<MotionValue<number>, number>(),
    mood: motionValue(0),
    hint: motionValue(0),
    /** A short lift or recoil when you have answered. */
    jolt: motionValue(0),
    yaw: motionValue(0),
    pitch: motionValue(0),
    /** 1 while this is the one you are dealing with. */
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
    // A promise kept or forgotten, or a message, counts more than how the meeting went.
    const feeling = feelingNow(id) ?? messageFeeling(id);
    const { mood, hint } = feeling !== null ? { mood: feeling, hint: 0 } : s.screen === 'map' ? { mood: 0, hint: 0 } : moodOf(s, seat);
    const answer = lastAnswer(s);
    if (answer !== me.answer) {
      me.answer = answer;
      if (answer?.reaction && partner(s) === seat && !still) {
        animate(me.jolt, 0, { ...JOLT, velocity: isPleased(s.mode, answer.correct) ? JOLT.velocity : -JOLT.velocity });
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
    live.heads[seat].set(0, hipY + rig.neck.y + 0.17, 0);
    scene.worldToLocal(target).sub(live.heads[seat]);
    scene.localToWorld(live.heads[seat]);
    const yaw = Math.atan2(target.x, target.z);
    const pitch = -Math.atan2(target.y, Math.hypot(target.x, target.z));
    go(me.yaw, clampTurn(yaw * 0.86, 0.92));
    go(me.pitch, clampTurn(pitch * 0.7, 0.4));

    // Small life
    const t = now * habit.pace;
    const breath = still ? 0 : Math.sin(t * 1.5 + habit.side + habit.pace * 7);
    const syllable = talk * mouthNow(live, t);
    const stress = talk * Math.sin(t * 4.1) * (0.6 + 0.4 * Math.sin(t * 1.7));
    const drift = still ? 0 : Math.sin(t * 0.37 + habit.pace * 9) * 0.02;

    // Body
    const lean = pose.lean + engaged * 0.05 + talk * 0.05 + stress * 0.02 + jolt * 0.13 + breath * 0.006;
    const tilt = pose.tilt * habit.side + drift * 0.4;
    parts.torso.position.y = hipY + Math.abs(jolt) * 0.018 + breath * 0.0015;
    parts.torso.rotation.set(lean, me.yaw.get() * 0.16, tilt);
    parts.head.rotation.set(
      me.pitch.get() + pose.headPitch - lean * 0.85 - jolt * 0.14 + stress * 0.07 - breath * 0.006,
      me.yaw.get() * 0.84 + drift + talk * Math.sin(t * 2.3) * 0.05,
      pose.headRoll * habit.side - tilt + stress * 0.03,
    );
    sitLegs(rig, hipY, still ? 0 : Math.sin(t * 1.1) * 0.02 * Math.max(0, me.mood.get() + 0.5));
    setEars(rig, animal, faceMood * -0.3 - Math.max(0, jolt) * 0.4 + Math.max(0, -jolt) * 0.6 - engaged * 0.08, breath * 0.02 + stress * 0.06);
    rig.tail?.rotation.set(breath * 0.03, Math.sin(t * (2 + Math.max(0, faceMood) * 3)) * (still ? 0 : 0.05 + Math.max(0, faceMood) * 0.12), 0);

    // Face
    const blink = blinkNow(me, now, still);
    const wide = Math.min(1, Math.abs(jolt) * 1.6);
    setFace(rig, {
      lid: Math.max(blink, (face.lidTop + face.lidLow) * (1 - wide * 0.7)),
      slant: face.slant,
      lift: face.brow + wide * 0.012 + Math.max(0, stress) * 0.006,
      doubt: face.doubt,
      lead: habit.side,
      eyeYaw: clampTurn(yaw - me.yaw.get(), 0.42),
      eyePitch: clampTurn(pitch - me.pitch.get(), 0.3),
      mouth: {
        ...mouth,
        grin: mouth.grin * (1 - syllable * 0.4),
        open: syllable * (1 - mouth.grin * 0.5) + (jolt < 0 ? -jolt * 0.5 : 0),
      },
    });

    // Arms
    parts.torso.updateMatrix();
    parts.head.updateMatrix();
    const inTorso = (v: Vector3) => {
      v.y -= rig.hip.y;
      return v.applyMatrix4(parts.torso.matrix);
    };
    const { x, y, z } = rig.shoulder;
    const table = TABLE / scale + 0.03;
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      inTorso(shoulder.set(side * x, y + pose.shoulders + Math.max(0, -jolt) * 0.02 + breath * 0.0015, z));
      const leads = side === habit.side;
      const folds = Math.max(pose.fold, leads ? 0 : pose.doubt);
      const thinks = leads ? pose.doubt : 0;
      const offers = leads ? pose.offer : 0;
      const talks = talk * (leads ? 1 : 0.28) * (1 - folds * 0.6);
      const hand = parts[`hand${end}`];

      wrist.set(side * (pose.handX + belly * 0.15 + offers * 0.05), table + offers * 0.05, pose.handZ);
      aimHand(hand.quaternion, fingers.set(-side * pose.fingersIn, 0, 1), palm.set(0, -1, 0));
      const blend = (amount: number) => {
        wrist.lerp(point, amount);
        hand.quaternion.slerp(turn, amount);
      };
      aimHand(turn, fingers.set(side * 0.35, 0.25, 1), palm.set(-side * 0.5, 1, 0));
      hand.quaternion.slerp(turn, offers);

      // The leading arm lies on top; the other hand disappears under it.
      if (leads) inTorso(point.set(-side * x * 0.45, y - 0.085, belly + 0.03));
      else inTorso(point.set(-side * x * 0.4, y - 0.115, belly + 0.005));
      aimHand(turn, fingers.set(-side, 0.15, -0.35), palm.set(0, 0, -1));
      blend(folds);
      // Chin in hand
      point.set(side * 0.035, -0.015, 0.165).applyMatrix4(parts.head.matrix).applyMatrix4(parts.chest.matrix).applyMatrix4(parts.torso.matrix);
      aimHand(turn, fingers.set(-side * 0.28, 1, 0.1), palm.set(-side * 0.55, 0, -1));
      blend(thinks);
      point.set(side * (x + 0.055 + stress * 0.025), hipY + 0.26 + stress * 0.03, 0.17 + Math.sin(t * 2.7) * 0.015);
      aimHand(turn, fingers.set(-side * 0.25, 0.5, 0.8), palm.set(-side * 0.75, 0.6, 0));
      blend(talks);

      wrist.y += Math.abs(jolt) * 0.03;
      const tucked = Math.max(folds, thinks);
      pole.set(side * MathUtils.lerp(0.9, 0.7, tucked), -1, MathUtils.lerp(-0.45, 0, tucked));
      reach(parts[`upperArm${end}`], parts[`foreArm${end}`], hand, shoulder, wrist, pole, rig.upperArm, rig.foreArm);
    }
  });

  return <primitive object={scene} scale={scale} />;
}

/** On the walk they chat, and look up when you come close. In a meeting, whoever talks has the room. */
function lookTarget(out: Vector3, screen: string, ending: string | null, seat: Seat, live: Live) {
  const { talking, heads, eye, you } = live;
  const gossip = () => out.copy(seat === 'left' ? heads.middle : seat === 'middle' ? heads[Math.sin(live.now * 0.5) > 0 ? 'left' : 'right'] : heads.middle);
  if (screen === 'map' && useOverhear.getState().now) {
    // They do not know that you are there, until they do.
    const { cast } = tableSituation;
    const gaze = gazeNow(useOverhear.getState().now, cast.find((one) => one.seat === seat)!.id);
    const other = cast.find((one) => one.id === gaze);
    return gaze === 'you' ? out.copy(you.head) : other ? out.copy(heads[other.seat]) : gossip();
  }
  if (screen === 'map') return Math.hypot(you.at.x - forest.clearing[0], you.at.z - forest.clearing[1]) < 4.5 ? out.copy(you.head) : gossip();
  if (screen === 'briefing') return out.copy(you.head);
  const { floor, trade, feedback } = useGame.getState();
  // Whoever has had enough of the negotiation has turned away from you.
  if (screen === 'meeting' && trade?.left.includes(tableSituation.cast.find((one) => one.seat === seat)!.id) && !feedback) return gossip();
  if (screen === 'meeting' && floor) {
    // They talk to each other, and turn to you when you step in.
    const { cast } = tableSituation;
    const gaze = floorGaze(floor, cast.find((one) => one.seat === seat)!.id, !!feedback);
    return out.copy(gaze === 'you' ? eye : heads[cast.find((one) => one.id === gaze)!.seat]);
  }
  if (screen === 'result' && ending === 'bad' && seat !== 'middle') return gossip();
  if (screen === 'result') return out.copy(you.head);
  if (talking && talking !== 'you' && talking !== seat) return out.copy(heads[talking]);
  return out.copy(eye);
}
