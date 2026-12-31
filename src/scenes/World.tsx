import { useGLTF, useProgress } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { MeshBasicMaterial, NoToneMapping, Vector3, type Mesh } from 'three';
import { folk } from '../game/content';
import { useGame } from '../stores/game';
import { saidNow, useOverhear } from '../stores/overhear';
import { heardAt, levelAt, useVoice } from '../stores/voice';
import { useWords } from '../stores/words';
import { MEETING, tableSituation, useWorld } from '../stores/world';
import { modelUrl } from './body';
import { Bushes } from './Bushes';
import { CameraRig } from './CameraRig';
import { Colleague } from './Colleague';
import { Company } from './Company';
import { planBeats, planLine, seatHeard, talkingAt } from './director';
import { ErrandMark } from './ErrandMark';
import { MessageMark } from './MessageMark';
import { Express } from './Express';
import forest from './forest.json';
import { Glow } from './Glow';
import { Knots } from './Knots';
import { Daylight, Land } from './Land';
import { Leaves } from './Leaves';
import { ease, newLive, seconds, wake, type Live } from './live';
import { Neighbour } from './Neighbour';
import { Phone } from './Phone';
import { Player } from './Player';
import { blendSky, time } from './shaders/light';
import { Plain, Woodwork } from './Woodwork';

const animals = ['rabbit' as const, ...tableSituation.cast.map((c) => c.animal), ...folk.map((f) => f.animal)];
/** The animals, the land and the plants. */
const FILES = new Set(animals).size + 2;
/** This code itself is a good part of the download, and it is here now. */
const CODE = 0.3;
const showLoaded = (share: number) => {
  const loaded = CODE + (1 - CODE) * Math.min(1, share);
  if (loaded > useWorld.getState().loaded) useWorld.setState({ loaded });
};
showLoaded(0);
// More files turn up while the first ones load; the basket never goes back.
useProgress.subscribe(({ loaded, total }) => showLoaded(loaded / Math.max(total, FILES)));
animals.forEach((animal) => useGLTF.preload(modelUrl(animal), false, true));

/** Wind and water need few frames while nobody moves. After a long wait even that ends. */
const IDLE_FRAME = 1000 / 30;
const REST_AFTER = 60;
/** Slower than this for a while, and the picture gives up its glow and sharpness. */
const SLOW_FRAME = 1 / 38;

/** Runs first in every frame: sets the time, who is talking, the sky, and when the next frame is due. */
function Clock({ live, onSlow }: { live: Live; onSlow: () => void }) {
  const invalidate = useThree((s) => s.invalidate);
  const [loop] = useState(() => ({ timer: 0, changedAt: 0, slow: 0, full: false }));

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const start = () => {
      live.still = motion.matches;
      live.now = loop.changedAt = seconds();
      wake(live);
      invalidate();
    };
    const stir = () => {
      const slept = seconds() - loop.changedAt > REST_AFTER;
      loop.changedAt = seconds();
      if (slept) invalidate();
    };
    live.beats = planBeats(useGame.getState(), null, seconds());
    start();
    motion.addEventListener('change', start);
    window.addEventListener('pointermove', stir);
    window.addEventListener('keydown', stir);
    window.addEventListener('pad', stir);
    const unsubscribe = useGame.subscribe((s, before) => {
      if (s.utterance !== before.utterance) live.beats = planBeats(s, before, seconds());
      start();
    });
    const unsubscribeWorld = useWorld.subscribe(start);
    const unsubscribeWords = useWords.subscribe(start);
    const unsubscribeOverhear = useOverhear.subscribe((s, before) => {
      const line = saidNow(s.now);
      if (line !== saidNow(before.now)) live.beats = planLine(line, seconds());
      start();
    });
    const unsubscribeVoice = useVoice.subscribe(start);
    return () => {
      motion.removeEventListener('change', start);
      window.removeEventListener('pointermove', stir);
      window.removeEventListener('keydown', stir);
      window.removeEventListener('pad', stir);
      unsubscribe();
      unsubscribeWorld();
      unsubscribeWords();
      unsubscribeOverhear();
      unsubscribeVoice();
      clearTimeout(loop.timer);
    };
  }, [live, loop, invalidate]);

  useFrame(() => {
    const now = seconds();
    const passed = now - live.now;
    live.delta = Math.min(passed, 0.1);
    live.now = now;
    if (!live.still) time.value = now;
    const { isLive, heard } = useVoice.getState();
    const open = isLive ? ease(live.sound?.open ?? 0, levelAt(heard, now), 28, live) : 0;
    live.sound = isLive ? { id: heardAt(heard, now)?.voice ?? null, open } : null;
    live.talking = isLive ? seatHeard(useGame.getState(), heard, now) : talkingAt(live.beats, now);
    if ((live.talking || live.sound?.id) && !live.still) wake(live, 1.5);

    // The sky remembers how the last meeting went.
    const { ending, screen } = useGame.getState();
    const over = screen === 'result' || screen === 'map' ? ending : null;
    if (blendSky(over === 'great' ? 'gold' : over === 'bad' ? 'grey' : 'day', live.still ? 1 : 1 - Math.exp(-1.6 * live.delta))) wake(live, 0.3);

    clearTimeout(loop.timer);
    const isAwake = now < live.awakeUntil;
    if (isAwake) invalidate();
    else if (live.still) {
      // Nothing moves, but heads turn when the next one talks.
      if (live.beats.some((beat) => now < beat.to)) loop.timer = window.setTimeout(invalidate, 250);
    } else if (now - loop.changedAt < REST_AFTER) loop.timer = window.setTimeout(invalidate, IDLE_FRAME);

    // Only frames that follow each other directly say how fast this device is.
    if (isAwake && loop.full && passed < 0.25) loop.slow = Math.max(0, loop.slow + (passed > SLOW_FRAME ? 1 : -1.5));
    if (loop.slow > 45) {
      loop.slow = 0;
      onSlow();
    }
    loop.full = isAwake;
  }, -1);
  return null;
}

/** Browsers may drop the WebGL context; it usually returns within moments. If not, give up on the scene. */
const CONTEXT_GRACE = 4000;
function ContextGuard() {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const canvas = gl.domElement;
    let timer = 0;
    const onLost = () => {
      timer = window.setTimeout(() => setLost(true), CONTEXT_GRACE);
    };
    const onRestored = () => {
      clearTimeout(timer);
      invalidate();
    };
    canvas.addEventListener('webglcontextlost', onLost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
      clearTimeout(timer);
      canvas.removeEventListener('webglcontextlost', onLost);
      canvas.removeEventListener('webglcontextrestored', onRestored);
    };
  }, [gl, invalidate]);
  if (lost) throw new Error('WebGL context lost');
  return null;
}

const [tableX, tableZ] = forest.clearing;
/** They sit around the table but turn towards your side of it. */
const facing = ([x, z]: number[]) => Math.atan2(tableX - x, tableZ + 1 - z);

/** A small light over the table: here is something to do. */
function Beacon({ live }: { live: Live }) {
  const mesh = useRef<Mesh>(null);
  const material = useMemo(() => {
    const result = new MeshBasicMaterial({ color: '#ffd873' });
    result.color.multiplyScalar(1.3);
    return result;
  }, []);
  useFrame(() => {
    const { near, mode } = useWorld.getState();
    const isShown = mode === 'walking' && useGame.getState().screen === 'map' && near !== MEETING;
    mesh.current!.visible = isShown;
    mesh.current!.position.y = forest.floor + 1.75 + (live.still ? 0 : Math.sin(live.now * 2) * 0.07);
    mesh.current!.rotation.y = live.still ? 0 : live.now;
  });
  return (
    <mesh ref={mesh} position={[tableX, 2, tableZ]} material={material} scale={[1, 1.5, 1]}>
      <octahedronGeometry args={[0.12]} />
    </mesh>
  );
}

function Scene({ live, onReady }: { live: Live; onReady: () => void }) {
  useEffect(onReady, [onReady]);
  return (
    <>
      <Land />
      <Express live={live} />
      <Player live={live} />
      {tableSituation.cast.map(({ id, seat, animal }) => {
        const spot = forest.seats[{ left: 0, middle: 1, right: 2 }[seat]];
        return (
          <group key={id} position={[spot[0], forest.floor, spot[1]]} rotation-y={facing(spot)}>
            <Colleague seat={seat} animal={animal} live={live} />
          </group>
        );
      })}
      <Company live={live} />
      {folk.map((one) => (
        <Neighbour key={one.id} one={one} live={live} />
      ))}
      <Leaves live={live} />
      <Bushes live={live} />
      <Phone live={live} />
      <Beacon live={live} />
      <ErrandMark live={live} />
      <MessageMark live={live} />
      <Knots live={live} />
    </>
  );
}

/** Keeps the sharp shadows where you are. */
function useFocus(live: Live) {
  const table = useMemo(() => new Vector3(tableX, 0, tableZ), []);
  const postcard = useMemo(() => new Vector3(2, 0, 3), []);
  return () => {
    if (useGame.getState().screen !== 'map') return table;
    return useWorld.getState().mode === 'opening' ? postcard : live.you.at;
  };
}

function hasWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** The forest. It shows what the stores say and moves the rabbit. Throws if it cannot run. */
export default function World() {
  const [supported] = useState(hasWebGL);
  const [live] = useState(newLive);
  const [isPlain, setIsPlain] = useState(false);
  const [onReady] = useState(() => () => useWorld.setState({ isReady: true }));
  const isReady = useWorld((s) => s.isReady);
  const focus = useFocus(live);
  if (!supported) throw new Error('No WebGL 2');
  return (
    <Canvas
      aria-hidden="true"
      frameloop="demand"
      dpr={isPlain ? 1 : [1, 1.75]}
      shadows="percentage"
      gl={{ antialias: true, toneMapping: NoToneMapping }}
      camera={{ near: 0.1, far: 200 }}
      style={{ position: 'absolute', inset: 0, touchAction: 'none', opacity: isReady ? 1 : 0, transition: 'opacity 0.6s' }}
    >
      <Clock live={live} onSlow={() => setIsPlain(true)} />
      <ContextGuard />
      <Suspense fallback={null}>
        <Scene live={live} onReady={onReady} />
      </Suspense>
      <CameraRig live={live} />
      <Daylight focus={focus} />
      {isPlain ? <Plain /> : <Glow />}
      <Woodwork live={live} />
    </Canvas>
  );
}
