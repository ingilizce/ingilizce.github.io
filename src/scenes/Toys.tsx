import { Html, useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, LineCurve3, MathUtils, Mesh, MeshStandardMaterial, Vector3, type Curve, type Group, type Material } from 'three';
import { ANCHOR_POSITION, SIZE, placePosition } from '../lesson/layout';
import { COLORS, NOUNS, sameSpot, type Anchor, type Command, type Movable, type Noun, type Spot } from '../lesson/words';
import { currentTask, isTaskDone, useLesson } from '../stores/lesson';
import { travelPath } from './framing';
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
const easeInOut = (t: number) => t * t * (3 - 2 * t);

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

export function Toy({ noun }: { noun: Movable }) {
  const outer = useRef<Group>(null);
  const inner = useRef<Group>(null);
  const state = useRef({
    /** Where the toy stands or is heading; undefined while in the hand. */
    spot: useLesson.getState().places[noun] as Spot | null | undefined,
    path: null as Curve<Vector3> | null,
    progress: 0,
    duration: 1,
    sinceLanding: Infinity,
    size: 1,
    celebrated: null as unknown,
  });

  useFrame(({ clock }, delta) => {
    const dt = step(delta);
    const me = state.current;
    const s = useLesson.getState();
    const pos = live.position[noun];
    const place = s.places[noun];
    const calm = reducedMotion();
    const held = s.held === noun;

    if (held) {
      const dragging = live.dragging === noun;
      if (dragging && !s.hover) target.copy(live.dragPoint);
      else {
        target.set(...placePosition(noun, dragging ? s.hover : place));
        if (!dragging) target.y += 0.07;
      }
      if (calm) pos.copy(target);
      else pos.lerp(target, 1 - Math.exp(-(s.hover ? 16 : 28) * dt));
      me.spot = undefined;
      me.path = null;
    } else if (me.spot === undefined || !sameSpot(me.spot, place)) {
      const leaving = me.path ? undefined : me.spot;
      target.set(...placePosition(noun, place));
      const distance = pos.distanceTo(target);
      if (calm) {
        pos.copy(target);
        me.path = null;
      } else {
        me.path = distance < 0.35 ? new LineCurve3(pos.clone(), target.clone()) : travelPath(noun, pos, leaving, place);
        me.progress = 0;
        me.duration = distance < 0.35 ? 0.12 : MathUtils.clamp(me.path.getLength() * 0.3, 0.45, 0.95);
      }
      me.spot = place;
    }

    if (me.path) {
      me.progress = Math.min(1, me.progress + dt / me.duration);
      me.path.getPointAt(easeInOut(me.progress), pos);
      if (me.progress === 1) {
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
    me.size = calm ? 1 : MathUtils.damp(me.size, held && !s.hover ? 1.12 : 1, 14, dt);
    inner.current!.scale.set(1 + flat / 2, 1 - flat, 1 + flat / 2).multiplyScalar(me.size);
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

/** In `say`: a translucent copy where the object should go. */
export function Ghost() {
  const task = useLesson((s) => (s.phase === 'say' && !isTaskDone(s) ? currentTask(s) : null));
  return task && <GhostToy key={`${task.movable} ${task.prep} ${task.anchor}`} task={task} />;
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
  if (s.held) return true;
  if (reducedMotion()) return false;
  if (s.phase === 'meet' && s.met.length < NOUNS.length) return true;
  return s.phase === 'say' && !isTaskDone(s);
}
