import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, BufferGeometry, Color, ConeGeometry, CylinderGeometry, Float32BufferAttribute, SphereGeometry, Vector3, type Group, type Mesh } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useGame } from '../stores/game';
import forest from './forest.json';
import { LAND } from './Land';
import type { Live } from './live';
import { paints } from './shaders/paint';
import { groundAt } from './walk';

const [HILL, SHORE] = forest.rope.ends.map(([x, y, z]) => new Vector3(x, y, z));
/** Turns what hangs there so that its x runs along the rope. */
const ALONG = Math.atan2(HILL.z - SHORE.z, SHORE.x - HILL.x);
/** Seconds from one end to the other. */
const RIDE = 26;
/** Where something is stuck: over flat, dry ground. */
const STUCK = 0.71;

/** A point on the rope: 0 on the hill, 1 at the shore. */
export function onRope(at: Vector3, t: number) {
  at.lerpVectors(HILL, SHORE, t);
  at.y -= forest.rope.sag * 4 * t * (1 - t);
  return at;
}

/** How the launch meeting ended decides what one sees here. Before the first, there is one basket on a test run. */
type Service = { baskets: number; size: number };
const TEST: Service = { baskets: 1, size: 1 };
const SERVICES: Record<string, Service> = { 'on-time': { baskets: 3, size: 1 }, tiny: { baskets: 1, size: 0.5 } };
/** Between two baskets, as a part of the rope. */
const GAP = 0.13;

function useBasket() {
  const land = useGLTF(LAND, false, true).scene;
  return (land.getObjectByName('basket') as Mesh).geometry;
}

/** Up and down the rope, with a pause at each end. */
function Baskets({ live, baskets, size }: Service & { live: Live }) {
  const geometry = useBasket();
  const group = useRef<Group>(null);
  useFrame(() => {
    const beat = live.still ? 0.3 : Math.abs(((live.now / RIDE) % 2) - 1);
    const way = Math.min(1, Math.max(0, beat * 1.2 - 0.1));
    const t = 0.05 + (0.9 - GAP * (baskets - 1)) * way ** 2 * (3 - 2 * way);
    group.current!.children.forEach((basket, i) => {
      onRope(basket.position, t + i * GAP);
      basket.rotation.z = live.still ? 0 : Math.sin(live.now * 1.6 + i) * 0.06;
    });
  });
  return (
    <group ref={group}>
      {Array.from({ length: baskets }, (_, i) => (
        <mesh key={i} geometry={geometry} material={paints.wood} rotation-y={ALONG} scale={size} castShadow />
      ))}
    </group>
  );
}

const tint = new Color();
/** One colour for the whole piece: the painted materials read it from the points. */
export function dye(geometry: BufferGeometry, color: string) {
  const { count } = geometry.getAttribute('position');
  tint.set(color);
  geometry.setAttribute('color', new Float32BufferAttribute(Array.from({ length: count }, () => tint.toArray()).flat(), 3));
  return geometry;
}
/** One mesh is cheaper to draw than its pieces. */
export function join(pieces: BufferGeometry[]) {
  const all = mergeGeometries(pieces);
  pieces.forEach((piece) => piece.dispose());
  return all;
}

const stuckAt = onRope(new Vector3(), STUCK);

/** Nuts on the ground, and the snail who was there first. */
function makeSpill() {
  const pieces: BufferGeometry[] = [];
  const put = (piece: BufferGeometry, color: string, x: number, y: number, z: number) =>
    pieces.push(dye(piece, color).translate(stuckAt.x + x, groundAt(stuckAt.x + x, stuckAt.z + z) + y, stuckAt.z + z));
  for (let i = 0; i < 13; i++) {
    const [turn, far] = [i * 2.4, 0.2 + 0.22 * Math.sqrt(i)];
    const [x, z] = [Math.cos(turn) * far, Math.sin(turn) * far];
    put(new SphereGeometry(0.095, 7, 5).rotateZ(turn), '#d59a4c', x, 0.08, z);
    put(new ConeGeometry(0.09, 0.07, 7).rotateZ(1.2).rotateY(turn), '#8a5636', x - Math.cos(turn) * 0.06, 0.1, z + Math.sin(turn) * 0.06);
  }
  const [x, z] = [-1.25, 0.55];
  put(new SphereGeometry(0.12, 8, 5).scale(2.1, 0.5, 0.8), '#e9cfa0', x, 0.05, z);
  put(new SphereGeometry(0.17, 8, 6).scale(1, 1, 0.65), '#b5663f', x + 0.04, 0.2, z);
  for (const side of [-1, 1]) put(new CylinderGeometry(0.012, 0.012, 0.16, 5).rotateZ(0.35), '#e9cfa0', x - 0.23, 0.14, z + side * 0.04);
  return join(pieces);
}

/** One basket, stuck on its way and leaning over what it has lost. */
function Crooked({ live }: { live: Live }) {
  const geometry = useBasket();
  const basket = useRef<Mesh>(null);
  const spill = useMemo(makeSpill, []);
  useEffect(() => () => spill.dispose(), [spill]);
  useFrame(() => {
    basket.current!.rotation.z = 0.78 + (live.still ? 0 : Math.sin(live.now * 1.1) * 0.03);
  });
  return (
    <>
      <mesh ref={basket} geometry={geometry} material={paints.wood} position={stuckAt} rotation-x={0.12} rotation-y={ALONG} castShadow />
      <mesh geometry={spill} material={paints.wood} castShadow receiveShadow />
    </>
  );
}

const LETTER = { high: 0.36, wide: 0.22, thick: 0.065 };
/** The bars of each letter, in parts of its size: left, bottom, width, height. A null is as thick as the brush. */
type Bar = [x: number, y: number, w: number | null, h: number | null];
const [LEFT, RIGHT, TOP, MIDDLE, BOTTOM]: Bar[] = [[0, 0, null, 1], [1, 0, null, 1], [0, 1, 1, null], [0, 0.5, 1, null], [0, 0, 1, null]];
const LETTERS: Record<string, Bar[]> = {
  C: [LEFT, TOP, BOTTOM],
  L: [LEFT, BOTTOM],
  O: [LEFT, RIGHT, TOP, BOTTOM],
  S: [TOP, MIDDLE, BOTTOM, [0, 0.5, null, 0.5], [1, 0, null, 0.5]],
  E: [LEFT, TOP, MIDDLE, BOTTOM],
  D: [LEFT, [0, 1, 0.75, null], [0, 0, 0.75, null], [1, 0.2, null, 0.6]],
};

/** Hangs on the rope at y = 0 and can be read from both sides. */
function makeSign() {
  const { high, wide, thick } = LETTER;
  const word = 'CLOSED';
  const [width, height, drop] = [2.05, 0.7, 0.45];
  const middle = -drop - height / 2;
  const step = wide + 0.09;
  const pieces = [dye(new BoxGeometry(width, height, 0.07).translate(0, middle, 0), '#e6bf8c')];
  for (const side of [-1, 1]) pieces.push(dye(new CylinderGeometry(0.016, 0.016, drop, 5).translate(side * width * 0.4, -drop / 2, 0), '#7a5a44'));
  for (const face of [0, Math.PI]) {
    [...word].forEach((letter, i) => {
      const start = (i - (word.length - 1) / 2) * step - wide / 2;
      for (const [x, y, w, h] of LETTERS[letter]) {
        const [across, up] = [w === null ? thick : w * wide, h === null ? thick : h * high];
        const bar = new BoxGeometry(across, up, 0.02);
        // The brush stays inside the letter.
        bar.translate(start + x * (wide - (w === null ? thick : 0)) + across / 2, middle - high / 2 + y * (high - (h === null ? thick : 0)) + up / 2, 0.042);
        pieces.push(dye(bar.rotateY(face), '#9a3320'));
      }
    });
  }
  return join(pieces);
}

function Closed({ live }: { live: Live }) {
  const sign = useRef<Mesh>(null);
  const geometry = useMemo(makeSign, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useFrame(() => {
    // It swings around the rope.
    sign.current!.rotation.set(live.still ? 0 : Math.sin(live.now * 1.2) * 0.07, ALONG, 0, 'YXZ');
  });
  return <mesh ref={sign} geometry={geometry} material={paints.wood} position={stuckAt} castShadow />;
}

/** The Nut Express, as you and the others left it in the launch meeting. */
export function Express({ live }: { live: Live }) {
  const ending = useGame((s) => s.progress.diary['story-launch']?.last ?? '');
  if (ending === 'crooked') return <Crooked live={live} />;
  if (ending === 'cancelled') return <Closed live={live} />;
  return <Baskets live={live} {...(SERVICES[ending] ?? TEST)} />;
}
