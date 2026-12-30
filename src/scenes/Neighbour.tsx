import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useState } from 'react';
import { MathUtils, Vector3 } from 'three';
import { folk } from '../game/content';
import type { Folk } from '../game/schema';
import { errandSpeech, useErrands } from '../stores/errands';
import { gazeNow, saidNow, useOverhear } from '../stores/overhear';
import { messageSpeech } from '../stores/messages';
import { handoverSpeech } from '../stores/promises';
import { closenessOf } from '../game/stroll';
import { companion, strollSpeech, useStroll } from '../stores/stroll';
import { sceneOf, useWords } from '../stores/words';
import { helloLine, useWorld } from '../stores/world';
import { ANKLE, BUILD, blinkNow, clampTurn, modelUrl, rigOf, setEars, setFace, setLeg, sitLegs } from './body';
import { walkers } from './beside';
import { armAt, bodyAt, footAt, gaitAt } from './gait';
import { ease, mouthNow, turnTo, wake, type Live } from './live';
import { aimHand, reach } from './rig';
import { heightAt } from './walk';

/** Which way they look when you are not there; the frog sits in his boat. */
const POSTS: Partial<Record<Folk[number]['animal'], { heading: number; seat?: number }>> = {
  badger: { heading: 0.2 },
  hedgehog: { heading: -0.7 },
  frog: { heading: 0.5, seat: 0.23 },
};

/** Where they are right now: at home, beside you or on the way back. */
export const placeOf = (animal: string) => {
  const { x, z } = walkers[animal];
  return { x, z };
};
/** Nobody of these is away on a walk. Those at the table never are. */
export const areHome = (ids: string[]) => folk.every(({ id, animal }) => !ids.includes(id) || walkers[animal].mode === 'home');

/** What their body says about you, from -2 to 2: ears back, how much they look at you on the way, and their mouth. */
const FEELS = [
  { ears: 0.8, look: -0.25, smile: 0, frown: 0.55 },
  { ears: 0.45, look: 0, smile: 0, frown: 0.25 },
  { ears: 0.1, look: 0.35, smile: 0.45, frown: 0 },
  { ears: -0.12, look: 0.65, smile: 0.9, frown: 0 },
  { ears: -0.28, look: 0.85, smile: 1, frown: 0 },
];

const shoulder = new Vector3();
const wrist = new Vector3();
const pole = new Vector3();
const fingers = new Vector3();
const palm = new Vector3();

/** Someone who lives here: turns to you, waves, and says hello. */
export function Neighbour({ one, live }: { one: Folk[number]; live: Live }) {
  const { scene } = useGLTF(modelUrl(one.animal), false, true);
  const rig = useMemo(() => rigOf(scene), [scene]);
  const { scale, belly } = BUILD[one.animal];
  const { heading, seat: boat } = POSTS[one.animal]!;
  const walker = walkers[one.animal];
  walker.scale = scale;
  const [me] = useState(() => ({ heading, yaw: 0, pitch: 0, wave: 0, talk: 0, blinkAt: 1 + Math.random() * 3, line: '', talkUntil: 0, greetUntil: 0, wasNear: false, seed: Math.random() * 9, moving: 0, ears: 0, smile: 0.3, frown: 0, hasParted: false }));

  useFrame(() => {
    const { now, still, you } = live;
    const { near, talk } = useWorld.getState();
    const { parts } = rig;
    const t = now + me.seed;
    const breath = still ? 0 : Math.sin(t * 1.7);
    const place = walker;
    const isAtHome = walker.mode === 'home';
    const seat = isAtHome ? boat : undefined;

    // Not to you, if they talk to each other and do not know that you are there.
    const { now: listening } = useOverhear.getState();
    const gaze = gazeNow(listening, one.id);
    const other = folk.find(({ id }) => id === gaze);
    const { x, z } = other ? placeOf(other.animal) : you.head;
    const dx = x - place.x;
    const dz = z - place.z;
    const isClose = Math.hypot(dx, dz) < (seat === undefined ? 4 : 5.5);
    const isNear = near === one.id;
    if (isNear && !me.wasNear) {
      me.greetUntil = now + 1.7;
      wake(live, 3);
    }
    me.wasNear = isNear;
    const { practice } = useWords.getState();
    const errand = errandSpeech(useErrands.getState().errand) ?? handoverSpeech() ?? messageSpeech() ?? strollSpeech();
    const stroll = companion() === one.id ? useStroll.getState().now!.talk! : null;
    const feels = stroll && FEELS[closenessOf(stroll) + 2];
    if (stroll?.step === 'parted' && !me.hasParted) me.greetUntil = now + 3;
    me.hasParted = stroll?.step === 'parted';
    const overheard = saidNow(listening);
    const line = errand?.who === one.id ? errand.text : talk?.id === one.id ? helloLine(talk)!.line.en : practice && isNear && practice.who === one.id ? (practice.answer ? sceneOf(practice).reaction : sceneOf(practice).use.line).en : overheard?.who === one.id ? overheard.say.en : '';
    if (line !== me.line) {
      me.line = line;
      me.talkUntil = line ? now + 0.5 + line.length * 0.064 : 0;
      wake(live, me.talkUntil - now + 1);
    }

    const towards = Math.atan2(dx, dz);
    const goal = isClose && seat === undefined ? towards : heading;
    if (isAtHome) walker.heading = me.heading += turnTo(me.heading, goal) * (still ? 1 : 1 - Math.exp(-4 * live.delta));
    else me.heading = walker.heading;
    // On a walk they look at you while you talk, and in between as much as they like you.
    const look = !stroll ? (isAtHome ? 1 : 0) : stroll.step === 'starting' || stroll.step === 'answered' ? feels!.look : Math.max(0.45, feels!.look);
    me.yaw = ease(me.yaw, isClose && look ? clampTurn(turnTo(me.heading, towards), 1) * look : Math.sin(t * 0.3) * 0.4, stroll ? 4 : 6, live);
    me.ears = ease(me.ears, feels?.ears ?? 0, 3, live);
    me.smile = ease(me.smile, feels?.smile ?? (isClose ? 0.9 : 0.3), 5, live);
    me.frown = ease(me.frown, feels?.frown ?? 0, 5, live);
    me.pitch = ease(me.pitch, isClose ? 0 : 0.06, 5, live);
    me.wave = ease(me.wave, now < me.greetUntil && !still ? 1 : 0, 9, live);
    const talks = live.sound ? live.sound.id === one.id : now < me.talkUntil;
    me.talk = ease(me.talk, talks && !still ? 1 : 0, 12, live);
    const stress = me.talk * Math.sin(t * 4.1);

    // The same walk as yours, for shorter or longer legs.
    const gait = gaitAt(walker.speed / scale);
    const body = bodyAt(walker.step, gait);
    me.moving = ease(me.moving, Math.min(1, walker.speed / 0.5), 14, live);
    const { moving } = me;
    const bob = moving * (still ? 0.35 : 1);
    const hipY = (seat === undefined ? rig.hip.y + body.up * bob : seat / scale + 0.035) + breath * 0.002;
    scene.position.set(walker.x, walker.y, walker.z);
    scene.rotation.y = me.heading;
    parts.torso.position.set(body.sway * bob, hipY, 0);
    parts.torso.rotation.set(0.02 + breath * 0.008 + me.talk * 0.04 + moving * 0.03, me.yaw * 0.2 + body.yaw * moving, Math.sin(t * 0.6) * (still ? 0 : 0.015) * (1 - moving) + body.roll * bob);
    parts.head.rotation.set(me.pitch - breath * 0.012 + stress * 0.05, me.yaw * 0.8 - body.yaw * moving, me.wave * 0.12 + stress * 0.04);
    setEars(rig, one.animal, me.wave * -0.2 + me.ears, breath * 0.03 + stress * 0.06);
    rig.tail?.rotation.set(0, Math.sin(t * (isClose ? 5 : 1.4)) * (still ? 0 : 0.12), 0);
    setFace(rig, {
      lid: Math.max(blinkNow(me, now, still), 0.05),
      slant: -0.08,
      lift: me.wave * 0.01 + Math.max(0, stress) * 0.008,
      mouth: { smile: me.smile, frown: me.frown, open: me.talk * mouthNow(live, t) + me.wave * 0.3 },
    });
    if (seat !== undefined) sitLegs(rig, hipY);
    // In the middle of a jump the legs trail behind.
    else if (walker.hop) for (const side of [1, -1] as const) setLeg(rig, side, rig.leg.x * 1.2, ANKLE + 0.09, -0.1 + side * 0.02, 0.7);
    else {
      const [sin, cos] = [Math.sin(me.heading), Math.cos(me.heading)];
      for (const side of [1, -1] as const) {
        const foot = footAt(walker.step + (side === 1 ? 0 : 0.5), gait, rig.ball, ANKLE);
        const footX = side * rig.leg.x * 1.05;
        const footZ = MathUtils.lerp(side * 0.012, foot.z, moving);
        // Each foot finds its own ground, as yours do.
        const under = heightAt(walker.x + (footX * cos + footZ * sin) * scale, walker.z + (footZ * cos - footX * sin) * scale);
        const ground = MathUtils.clamp((under - walker.y) / scale, -0.06, 0.09);
        setLeg(rig, side, rig.leg.x * 1.05, MathUtils.lerp(ANKLE, foot.y, moving) + ground, footZ, foot.pitch * moving, foot.toes * moving);
      }
    }

    parts.torso.updateMatrix();
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      shoulder.set(side * rig.shoulder.x, rig.shoulder.y - rig.hip.y, 0).applyMatrix4(parts.torso.matrix);
      const isRod = seat !== undefined;
      wrist.set(side * (belly + 0.045), hipY + 0.045, isRod ? 0.12 : 0.03 + me.talk * 0.08);
      wrist.y += me.talk * (0.1 + Math.max(0, stress * side) * 0.07);
      // An arm goes with the leg on the other side.
      wrist.z += Math.sin(armAt(walker.step + (side === 1 ? 0.5 : 0), gait).upper) * 0.26 * moving;
      if (side === -1) {
        const up = me.wave;
        wrist.x += (-(belly + 0.13) - wrist.x) * up;
        wrist.y += (hipY + 0.40 - wrist.y) * up;
        wrist.x += Math.sin(t * 13) * 0.035 * up;
      }
      const hand = parts[`hand${end}`];
      const raised = side === -1 ? me.wave : me.talk * 0.6;
      aimHand(hand.quaternion, fingers.set(side * 0.2, raised * 2 - 1, 0.3), palm.set(-side * (1 - raised), 0, raised));
      reach(parts[`upperArm${end}`], parts[`foreArm${end}`], hand, shoulder, wrist, pole.set(side * 0.7, -0.4, -0.7), rig.upperArm, rig.foreArm);
    }
  });

  return <primitive object={scene} scale={scale} />;
}
