import { Html, useGLTF } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { animate, motionValue, springValue } from 'motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Color, LineCurve3, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Curve, type Group, type Material } from 'three';
import { ANCHOR_POSITION, SIZE, placePosition } from '../lesson/layout';
import { COLORS, NOUNS, sameSpot, type Anchor, type Command, type Movable, type Noun, type Spot } from '../lesson/words';
import { currentTask, isTaskDone, useLesson } from '../stores/lesson';
import { dragPosition, travelPath } from './framing';
import { live, reducedMotion } from './live';

const url = (noun: Noun) => `/models/${noun}.glb`;
// The two flags keep drei from setting up decoders that are fetched from a CDN.
const useModel = (noun: Noun) => useGLTF(url(noun), false, false).scene;
NOUNS.forEach((noun) => useGLTF.preload(url(noun), false, false));

const eachMesh = (root: Group, fn: (mesh: Mesh) => void) =>
  root.traverse((o) => {
    if (o instanceof Mesh) fn(o);
  });

function Model({ noun }: { noun: Noun }) {
  const scene = useModel(noun);
  useEffect(() => {
    eachMesh(scene, (mesh) => {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    });
  }, [scene]);
  return <primitive object={scene} />;
}

/** After an idle spell the first delta is huge; animations must not skip because of it. */
const step = (delta: number) => Math.min(delta, 1 / 20);

const HOP = 0.32;
const SETTLE = 0.55;
const SQUASH = 0.16;
/** Damped wobble that starts squashed flat and ends at 0. */
const wobble = (t: number) => (t < SETTLE ? Math.exp(-8 * t) * Math.cos(20 * t) * (1 - t / SETTLE) : 0);
const hop = (t: number) => (t < HOP ? Math.sin((Math.PI * t) / HOP) : 0);

const CUE_EVERY = 3.6;
/** In `meet`, objects not heard yet take turns to hop a little. */
const cue = (noun: Noun, time: number) => {
  const s = useLesson.getState();
  if (s.phase !== 'meet' || s.met.includes(noun)) return 0;
  const t = (time % CUE_EVERY) - NOUNS.indexOf(noun) * 0.45;
  return t > 0 ? hop(t * 0.7) : 0;
};

/** Hop height (0..1) and squash of a noun for this frame. */
function react(noun: Noun, time: number, dt: number) {
  if (reducedMotion()) return { up: 0, squash: 0 };
  const t = (live.sinceTap[noun] ?? Infinity) + dt;
  live.sinceTap[noun] = t;
  return { up: hop(t) + cue(noun, time) * 0.45, squash: t > HOP ? wobble(t - HOP) : 0 };
}

export function Furniture({ noun }: { noun: Anchor }) {
  const ref = useRef<Group>(null);
  useFrame(({ clock }, delta) => {
    const { up, squash } = react(noun, clock.elapsedTime, step(delta));
    const pose = live.furniture[noun];
    pose.lift = up * 0.07;
    pose.stretch = 1 - squash * 0.05;
    ref.current!.position.y = pose.lift;
    ref.current!.scale.set(1 + squash * 0.025, pose.stretch, 1 + squash * 0.025);
  });
  return (
    <group position={ANCHOR_POSITION[noun]}>
      <group ref={ref}>
        <Model noun={noun} />
      </group>
      <Label noun={noun} />
    </group>
  );
}

const target = new Vector3();

/** Below this the toy counts as arrived; a spring only creeps the rest of the way. */
const ARRIVED = 0.985;
const LEAN = 0.35;

export function Toy({ noun }: { noun: Movable }) {
  const outer = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const invalidate = useThree((s) => s.invalidate);
  const [me] = useState(() => {
    const leanTo = motionValue(0);
    return {
      /** Where the toy stands or is heading; undefined while in the hand. */
      spot: useLesson.getState().places[noun] as Spot | null | undefined,
      path: null as Curve<Vector3> | null,
      progress: motionValue(0),
      /** 0 where it was grabbed, 1 in the hand: closer to the viewer and a little larger. */
      lift: motionValue(0),
      leanTo,
      lean: springValue(leanTo, { stiffness: 260, damping: 16 }),
      grabbedAt: null as Vector3 | null,
      lastX: 0,
      sinceLanding: Infinity,
      celebrated: null as unknown,
    };
  });

  // Motion runs its own clock; the canvas only draws when asked to.
  useEffect(() => {
    const stops = [me.progress, me.lift, me.lean].map((value) => value.on('change', () => invalidate()));
    return () => {
      stops.forEach((stop) => stop());
      [me.progress, me.lift, me.lean].forEach((value) => value.stop());
    };
  }, [me, invalidate]);

  useFrame(({ clock, camera, size }, delta) => {
    const dt = step(delta);
    const s = useLesson.getState();
    const pos = live.position[noun];
    const place = s.places[noun];
    const calm = reducedMotion();
    const dragging = live.dragging === noun;
    const held = dragging || s.held === noun;

    if (dragging) {
      if (!me.grabbedAt) {
        me.grabbedAt = pos.clone();
        me.lastX = live.pointer.x;
        me.progress.stop();
        if (calm) me.lift.jump(1);
        else animate(me.lift, 1, { type: 'spring', visualDuration: 0.16, bounce: 0.2 });
      }
      const lift = me.lift.get();
      const { x, y, lift: finger } = live.pointer;
      dragPosition(pos, noun, { x, y: y - finger * Math.min(1, lift) }, me.grabbedAt, Math.min(1, lift), camera, size);
      // Lean into the movement, as if held loosely from above.
      if (!calm && delta > 0) me.leanTo.set(MathUtils.clamp((me.lastX - x) / dt / 2600, -LEAN, LEAN));
      me.lastX = x;
    } else if (me.grabbedAt) {
      me.grabbedAt = null;
      me.leanTo.set(0);
      if (calm) me.lift.jump(0);
      else animate(me.lift, 0, { type: 'spring', visualDuration: 0.25, bounce: 0 });
    }

    if (held) {
      if (!dragging) {
        // Picked with the keyboard: wait just above the ground.
        target.set(...placePosition(noun, place)).y += 0.07;
        if (calm) pos.copy(target);
        else pos.lerp(target, 1 - Math.exp(-16 * dt));
      }
      me.spot = undefined;
      me.path = null;
    } else if (me.spot === undefined || !sameSpot(me.spot, place)) {
      const leaving = me.path ? undefined : me.spot;
      target.set(...placePosition(noun, place));
      me.spot = place;
      if (calm) {
        pos.copy(target);
        me.path = null;
      } else {
        const near = pos.distanceTo(target) < 0.35;
        me.path = near ? new LineCurve3(pos.clone(), target.clone()) : travelPath(noun, pos, leaving, place);
        me.progress.jump(0);
        const released = leaving === undefined;
        animate(me.progress, 1, {
          type: 'spring',
          visualDuration: near ? 0.14 : MathUtils.clamp(me.path.getLength() * (released ? 0.14 : 0.22), 0.22, 0.6),
          bounce: 0,
        });
      }
    }

    if (me.path) {
      const progress = me.progress.get();
      if (progress < ARRIVED) me.path.getPointAt(Math.max(0, progress), pos);
      else {
        me.path.getPointAt(1, pos);
        me.path = null;
        me.sinceLanding = 0;
      }
    }

    // The right answer is celebrated on arrival, once.
    const settled = !held && !me.path;
    if (settled && s.feedback?.kind === 'correct' && s.feedback.said.movable === noun && me.celebrated !== s.feedback) {
      me.celebrated = s.feedback;
      if (!calm) {
        live.sinceTap[noun] = -0.12;
        live.landed = pos.clone();
      }
    }

    const { up, squash } = react(noun, clock.elapsedTime, dt);
    me.sinceLanding += dt;
    const flat = (calm ? 0 : wobble(me.sinceLanding) + squash) * SQUASH;
    const rides = settled && place && (place.prep === 'on' || place.prep === 'in') ? live.furniture[place.anchor] : null;
    const y = rides ? pos.y * rides.stretch + rides.lift : pos.y;
    outer.current!.position.set(pos.x, y + up * 0.13, pos.z);
    // Turn about the middle, so that leaning does not move the toy off the pointer.
    const half = SIZE[noun][1] / 2;
    const lean = calm ? 0 : me.lean.get();
    const scale = calm ? 1 : 1 + me.lift.get() * 0.08;
    inner.current!.rotation.z = lean;
    inner.current!.scale.set(1 + flat / 2, 1 - flat, 1 + flat / 2).multiplyScalar(scale);
    const risen = half * (1 - Math.cos(lean) * scale);
    inner.current!.position.set(half * Math.sin(lean) * scale, held ? risen : Math.max(0, risen), 0);
  });

  return (
    <group ref={outer} position={live.position[noun]}>
      <group ref={inner}>
        <Model noun={noun} />
      </group>
      <Label noun={noun} />
    </group>
  );
}

/** Dark or white text, whichever reads better on the object's colour. */
const inkOn = (hex: string) => {
  const { r, g, b } = new Color(hex);
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return 1.05 / (luminance + 0.05) > (luminance + 0.05) / 0.06 ? '#fff' : '#10231d';
};

function Label({ noun }: { noun: Noun }) {
  const shown = useLesson((s) => s.focused === noun);
  if (!shown) return null;
  return (
    <Html
      center
      position={[0, SIZE[noun][1] + 0.2, 0]}
      zIndexRange={[5, 0]}
      pointerEvents="none"
      style={{
        pointerEvents: 'none',
        userSelect: 'none',
        whiteSpace: 'nowrap',
        padding: '0.2em 0.7em 0.28em',
        borderRadius: '999px',
        fontSize: 'clamp(1.125rem, 0.9rem + 1vw, 1.6rem)',
        fontWeight: 700,
        lineHeight: 1.2,
        color: inkOn(COLORS[noun]),
        background: COLORS[noun],
      }}
    >
      <span lang="en">{noun}</span>
    </Html>
  );
}

/** A translucent copy: in `say`, where the object should go; while moving something, where it will land. */
export function Ghost() {
  const task = useLesson((s) => (s.phase === 'say' && !isTaskDone(s) ? currentTask(s) : null));
  const held = useLesson((s) => s.held);
  const hover = useLesson((s) => s.hover);
  const shown = held && hover ? { movable: held, ...hover } : task;
  return shown && <GhostToy key={`${shown.movable} ${shown.prep} ${shown.anchor}`} task={shown} />;
}

function GhostToy({ task }: { task: Command }) {
  const scene = useModel(task.movable);
  const { copy, materials } = useMemo(() => {
    const copy = scene.clone(true);
    const materials: Material[] = [];
    const fade = (m: Material) => {
      const faded = m.clone();
      faded.transparent = true;
      faded.opacity = 0.6;
      if (faded instanceof MeshStandardMaterial) {
        faded.emissive.set('#fff');
        faded.emissiveMap = null;
        faded.emissiveIntensity = 0.28;
      }
      materials.push(faded);
      return faded;
    };
    eachMesh(copy, (mesh) => {
      mesh.castShadow = false;
      mesh.receiveShadow = false;
      mesh.material = Array.isArray(mesh.material) ? mesh.material.map(fade) : fade(mesh.material);
    });
    return { copy, materials };
  }, [scene]);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);

  useFrame(({ clock }) => {
    const opacity = reducedMotion() ? 0.62 : 0.62 + 0.14 * Math.sin(clock.elapsedTime * 2.6);
    for (const m of materials) m.opacity = opacity;
  });
  return (
    <group position={placePosition(task.movable, task)}>
      <primitive object={copy} />
      <mesh rotation-x={-Math.PI / 2} position-y={0.012}>
        <ringGeometry args={[0.15, 0.175, 40]} />
        <meshBasicMaterial color="#fff" transparent opacity={0.8} depthWrite={false} />
      </mesh>
    </group>
  );
}

/** True while something in the room still moves: the canvas renders on demand. */
export function isLively() {
  const s = useLesson.getState();
  if (s.held || live.dragging) return true;
  if (reducedMotion()) return false;
  if (s.phase === 'meet' && s.met.length < NOUNS.length) return true;
  return s.phase === 'say' && !isTaskDone(s);
}
