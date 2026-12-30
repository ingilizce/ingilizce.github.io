import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useMemo, useState } from 'react';
import { Vector3 } from 'three';
import { folk } from '../game/content';
import type { Folk } from '../game/schema';
import { errandSpeech, useErrands } from '../stores/errands';
import { gazeNow, saidNow, useOverhear } from '../stores/overhear';
import { messageSpeech } from '../stores/messages';
import { handoverSpeech } from '../stores/promises';
import { sceneOf, useWords } from '../stores/words';
import { helloLine, useWorld } from '../stores/world';
import { ANKLE, BUILD, blinkNow, clampTurn, modelUrl, rigOf, setEars, setFace, setLeg, sitLegs } from './body';
import forest from './forest.json';
import { ease, mouthNow, turnTo, wake, type Live } from './live';
import { aimHand, reach } from './rig';
import { heightAt } from './walk';

/** Which way they look when you are not there; the frog sits in his boat. */
const POSTS: Partial<Record<Folk[number]['animal'], { heading: number; seat?: number }>> = {
  badger: { heading: 0.2 },
  hedgehog: { heading: -0.7 },
  frog: { heading: 0.5, seat: 0.23 },
};

export const placeOf = (animal: string) => {
  const [x, z] = forest.folk[animal as keyof typeof forest.folk];
  return { x, z };
};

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
  const { heading, seat } = POSTS[one.animal]!;
  const place = useMemo(() => {
    const { x, z } = placeOf(one.animal);
    return new Vector3(x, seat === undefined ? heightAt(x, z) : 0, z);
  }, [one, seat]);
  const [me] = useState(() => ({ heading, yaw: 0, pitch: 0, wave: 0, talk: 0, blinkAt: 1 + Math.random() * 3, line: '', talkUntil: 0, greetUntil: 0, wasNear: false, seed: Math.random() * 9 }));

  useFrame(() => {
    const { now, still, you } = live;
    const { near, talk } = useWorld.getState();
    const { parts } = rig;
    const t = now + me.seed;
    const breath = still ? 0 : Math.sin(t * 1.7);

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
    const errand = errandSpeech(useErrands.getState().errand) ?? handoverSpeech() ?? messageSpeech();
    const overheard = saidNow(listening);
    const line = errand?.who === one.id ? errand.text : talk?.id === one.id ? helloLine(talk)!.line.en : practice && isNear && practice.who === one.id ? (practice.answer ? sceneOf(practice).reaction : sceneOf(practice).use.line).en : overheard?.who === one.id ? overheard.say.en : '';
    if (line !== me.line) {
      me.line = line;
      me.talkUntil = line ? now + 0.5 + line.length * 0.064 : 0;
      wake(live, me.talkUntil - now + 1);
    }

    const towards = Math.atan2(dx, dz);
    const goal = isClose && seat === undefined ? towards : heading;
    me.heading += turnTo(me.heading, goal) * (still ? 1 : 1 - Math.exp(-4 * live.delta));
    me.yaw = ease(me.yaw, isClose ? clampTurn(turnTo(me.heading, towards), 1) : Math.sin(t * 0.3) * 0.4, 6, live);
    me.pitch = ease(me.pitch, isClose ? 0 : 0.06, 5, live);
    me.wave = ease(me.wave, now < me.greetUntil && !still ? 1 : 0, 9, live);
    const talks = live.sound ? live.sound.id === one.id : now < me.talkUntil;
    me.talk = ease(me.talk, talks && !still ? 1 : 0, 12, live);
    const stress = me.talk * Math.sin(t * 4.1);

    const hipY = (seat === undefined ? rig.hip.y : seat / scale + 0.035) + breath * 0.002;
    scene.rotation.y = me.heading;
    parts.torso.position.y = hipY;
    parts.torso.rotation.set(0.02 + breath * 0.008 + me.talk * 0.04, me.yaw * 0.2, Math.sin(t * 0.6) * (still ? 0 : 0.015));
    parts.head.rotation.set(me.pitch - breath * 0.012 + stress * 0.05, me.yaw * 0.8, me.wave * 0.12 + stress * 0.04);
    setEars(rig, one.animal, me.wave * -0.2, breath * 0.03 + stress * 0.06);
    rig.tail?.rotation.set(0, Math.sin(t * (isClose ? 5 : 1.4)) * (still ? 0 : 0.12), 0);
    setFace(rig, {
      lid: Math.max(blinkNow(me, now, still), 0.05),
      slant: -0.08,
      lift: me.wave * 0.01 + Math.max(0, stress) * 0.008,
      mouth: { smile: isClose ? 0.9 : 0.3, open: me.talk * mouthNow(live, t) + me.wave * 0.3 },
    });
    if (seat === undefined) for (const side of [1, -1] as const) setLeg(rig, side, rig.leg.x * 1.05, ANKLE, side * 0.012);
    else sitLegs(rig, hipY);

    parts.torso.updateMatrix();
    for (const side of [1, -1] as const) {
      const end = side === 1 ? 'L' : 'R';
      shoulder.set(side * rig.shoulder.x, rig.shoulder.y - rig.hip.y, 0).applyMatrix4(parts.torso.matrix);
      const isRod = seat !== undefined;
      wrist.set(side * (belly + 0.045), hipY + 0.045, isRod ? 0.12 : 0.03 + me.talk * 0.08);
      wrist.y += me.talk * (0.1 + Math.max(0, stress * side) * 0.07);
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

  return <primitive object={scene} scale={scale} position={place} />;
}
