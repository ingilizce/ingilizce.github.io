import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, TorusGeometry, TubeGeometry, Vector3, type BufferGeometry, type Group } from 'three';
import { callKey, calls } from '../game/calls';
import { useCalls } from '../stores/calls';
import { useGame } from '../stores/game';
import { useWorld } from '../stores/world';
import { dye, join, onRope } from './Express';
import { ease, wake, type Live } from './live';
import { paints } from './shaders/paint';
import { HANGS, facing, post } from './telephone';

/** Seen this far away, in metres. */
const SEEN = 16;
const STRING = '#f3e3bd';
/** How far the string hangs below the rope of the baskets. */
const BELOW = 0.07;

/** A board on the post with a small roof, as rain is bad for the line. The post is at x = z = 0, and +z looks at you. */
function makeBoard() {
  const roof = (side: number) => dye(new BoxGeometry(0.31, 0.03, 0.4).rotateZ(side * -0.5).translate(side * 0.125, 1.2, 0.3), '#3f8576');
  return join([
    dye(new BoxGeometry(0.36, 0.54, 0.045).translate(0, 0.86, 0.17), '#e6bf8c'),
    // Under the roof, with the peg that holds the can.
    dye(new BoxGeometry(0.05, 0.05, 0.3).translate(0, 1.15, 0.3), '#8a5a45'),
    dye(new CylinderGeometry(0.014, 0.014, 0.05, 5).translate(0, 1.11, HANGS.out), '#4b3a3a'),
    roof(1),
    roof(-1),
  ]);
}

/** The can on its loop of string. Its opening looks at you, and it swings around the peg at y = 0. */
function makeCan() {
  const y = HANGS.up - 1.09;
  const lying = (piece: BufferGeometry, z: number) => piece.rotateX(Math.PI / 2).translate(0, y, z);
  return join([
    dye(lying(new CylinderGeometry(0.09, 0.09, 0.19, 10), 0), '#d8d3cf'),
    dye(lying(new CylinderGeometry(0.094, 0.094, 0.1, 10), -0.005), '#c4573b'),
    dye(lying(new CylinderGeometry(0.074, 0.074, 0.01, 10), 0.093), '#4c3037'),
    dye(new TorusGeometry(0.086, 0.011, 5, 10).translate(0, y, 0.093), '#f0e9df'),
    ...[-1, 1].map((side) => dye(new CylinderGeometry(0.007, 0.007, 0.16, 4).rotateZ(side * 0.45).translate(side * 0.037, y + 0.16, 0), STRING)),
  ]);
}

/** From the back of the can up the post, and then along the rope to whoever is at the other end. */
function makeLine() {
  const at = (out: number, up: number) => new Vector3(post.x + Math.sin(facing) * out, post.y + up, post.z + Math.cos(facing) * out);
  const along = Array.from({ length: 15 }, (_, i) => {
    const t = 1 - i / 14;
    const point = onRope(new Vector3(), t);
    point.y -= BELOW + 0.16 * Math.sin(Math.PI * t);
    return point;
  });
  const points = [at(HANGS.out - 0.09, HANGS.up), at(0.21, HANGS.up + 0.2), at(0.2, 1.9), ...along];
  return dye(new TubeGeometry(new CatmullRomCurve3(points, false, 'catmullrom', 0.2), 72, 0.011, 4), STRING);
}

const isNew = () => {
  const { diary } = useGame.getState().progress;
  return calls.some((call) => !diary[callKey(call)]);
};

/** The tin-can telephone of the Nut Express. Three dots over it, as over a bush, mean that there is something new to hear. */
export function Phone({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const [board, tin, line] = useMemo(() => [makeBoard(), makeCan(), makeLine()], []);
  useEffect(() => () => [board, tin, line].forEach((one) => one.dispose()), [board, tin, line]);
  const swing = useRef<Group>(null);
  const dots = useRef<Group>(null);

  useEffect(
    () =>
      useCalls.subscribe(() => {
        wake(live, 2);
        invalidate();
      }),
    [live, invalidate],
  );

  useFrame(() => {
    const { now: calling } = useCalls.getState();
    const { at } = live.you;
    const isWalking = useWorld.getState().mode === 'walking' && useGame.getState().screen === 'map';
    const rings = isWalking && !calling && Math.hypot(at.x - post.x, at.z - post.z) < SEEN && isNew();
    // Two short shakes and a rest while it rings, a small hum while somebody talks.
    const shake = rings ? Math.max(0, Math.sin(live.now * 2.2)) * Math.sin(live.now * 21) * 0.16 : calling?.playing ? Math.sin(live.now * 34) * 0.02 : 0;
    swing.current!.rotation.z = live.still ? 0 : shake + Math.sin(live.now * 1.3) * 0.02;
    const group = dots.current!;
    const size = ease(group.scale.x, rings ? 1 : 0.001, 7, live);
    group.visible = size > 0.01;
    group.scale.setScalar(size);
    group.children.forEach((dot, k) => (dot.position.y = live.still ? 0 : Math.max(0, Math.sin(live.now * 3 - k * 0.7)) * 0.06));
  });

  return (
    <>
      <group position={[post.x, post.y, post.z]} rotation-y={facing}>
        <mesh geometry={board} material={paints.wood} castShadow receiveShadow />
        <group ref={swing} position={[0, 1.09, HANGS.out]}>
          <mesh geometry={tin} material={paints.wood} castShadow />
        </group>
        <group ref={dots} position={[0, 1.55, 0.3]} scale={0.001}>
          {[-1, 0, 1].map((k) => (
            <mesh key={k} position-x={k * 0.14}>
              <icosahedronGeometry args={[0.045, 1]} />
              <meshBasicMaterial color="#fff3cf" />
            </mesh>
          ))}
        </group>
      </group>
      <mesh geometry={line} material={paints.wood} />
    </>
  );
}
