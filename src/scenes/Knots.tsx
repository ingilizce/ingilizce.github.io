import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BoxGeometry, CatmullRomCurve3, CylinderGeometry, TorusGeometry, TorusKnotGeometry, TubeGeometry, Vector3, type BufferGeometry, type Mesh } from 'three';
import { openPromises, type Knot } from '../game/promises';
import type { CastMember } from '../game/schema';
import { useGame } from '../stores/game';
import { lineNow } from '../stores/promises';
import { useSpoken } from '../stores/spoken';
import { tableSituation } from '../stores/world';
import { planLine, SEATS, type Seat } from './director';
import { dye, join } from './Express';
import { seconds, wake, type Live } from './live';
import { POST, RAIL, SAG, alongRail } from './rail';
import { paints } from './shaders/paint';
import { groundAt } from './walk';

const ROPE = '#d3a970';
const WOOD = '#8a5a3c';
/** The colours of the three, as in global.css. */
const RIBBON: Record<Seat, string> = { left: '#e0a526', middle: '#c4472f', right: '#2f6b57' };
/** Around the vertical axis, so that x runs along the rope. */
const ALONG = Math.atan2(RAIL[0].z - RAIL[1].z, RAIL[1].x - RAIL[0].x);

/** A point on the rope: 0 at the first post, 1 at the second. */
function onRail(t: number) {
  const { x, z } = alongRail(t);
  const [low, high] = RAIL.map((post) => groundAt(post.x, post.z));
  return new Vector3(x, low + (high - low) * t + POST.rope - SAG * 4 * t * (1 - t), z);
}

function makeRail() {
  const posts = RAIL.flatMap(({ x, z }) => {
    const ground = groundAt(x, z);
    // A little into the ground, and a cap on top.
    return [
      dye(new CylinderGeometry(POST.thick * 0.9, POST.thick * 1.15, POST.high + 0.1, 6).translate(x, ground + POST.high / 2 - 0.05, z), WOOD),
      dye(new CylinderGeometry(POST.thick * 0.5, POST.thick * 1.3, 0.06, 6).translate(x, ground + POST.high + 0.03, z), ROPE),
    ];
  });
  const rope = new TubeGeometry(new CatmullRomCurve3([0, 0.25, 0.5, 0.75, 1].map(onRail)), 16, 0.02, 5);
  return join([...posts, dye(rope, ROPE)]);
}

/** Hangs on the rope at y = 0. Tight and small, or loose enough to slip open; a ribbon tells whose it is. */
function makeKnot(knot: Knot, seat: Seat) {
  const pieces: BufferGeometry[] = [];
  let low: number;
  if (knot === 'loose') {
    low = -0.27;
    pieces.push(new TorusGeometry(0.13, 0.02, 5, 14).scale(0.8, 1, 1).rotateY(0.35).translate(0, -0.13, 0));
    pieces.push(new TorusGeometry(0.045, 0.02, 5, 9).rotateY(1.2));
  } else {
    low = -0.09;
    pieces.push(new TorusKnotGeometry(0.055, 0.026, 36, 5));
    for (const side of [-1, 1]) pieces.push(new CylinderGeometry(0.018, 0.022, 0.13, 5).rotateZ(side * 0.5).translate(side * 0.05, -0.1, 0.02));
  }
  return join([...pieces.map((piece) => dye(piece, ROPE)), dye(new BoxGeometry(0.075, 0.17, 0.014).translate(0, low - 0.09, 0.012), RIBBON[seat])]);
}

function Knotted({ knot, seat, live }: { knot: Knot; seat: Seat; live: Live }) {
  const mesh = useRef<Mesh>(null);
  const geometry = useMemo(() => makeKnot(knot, seat), [knot, seat]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  // Everybody has a place on the rope, in the order they sit.
  const place = SEATS.indexOf(seat);
  const at = useMemo(() => onRail((place + 1) / (SEATS.length + 1)), [place]);
  useFrame(() => {
    // A loose knot swings more.
    mesh.current!.rotation.set(live.still ? 0 : Math.sin(live.now * 1.4 + place) * (knot === 'loose' ? 0.16 : 0.05), ALONG, 0, 'YXZ');
  });
  return <mesh ref={mesh} geometry={geometry} material={paints.wood} position={at} castShadow />;
}

const seatOf = (who: string) => tableSituation.cast.find(({ id }: CastMember) => id === who)!.seat;

/** The rope beside the table: a tight knot for a firm promise, a loose one for "I'll see". No knot is no debt. */
export function Knots({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const progress = useGame((s) => s.progress);
  const open = useMemo(() => openPromises(progress), [progress]);
  const rail = useMemo(makeRail, []);
  useEffect(() => () => rail.dispose(), [rail]);
  useEffect(
    () =>
      useSpoken.subscribe(({ parts }, before) => {
        const line = parts !== before.parts && parts.length ? lineNow() : null;
        if (!line) return;
        // Without sound, the text tells how long somebody at the table talks.
        live.beats = planLine(line, seconds());
        wake(live, 4);
        invalidate();
      }),
    [live, invalidate],
  );
  return (
    <>
      <mesh geometry={rail} material={paints.wood} castShadow receiveShadow />
      {open.map(({ request, knot }) => (
        <Knotted key={request.id} knot={knot} seat={seatOf(request.who)} live={live} />
      ))}
    </>
  );
}
