import { useGLTF } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Mesh, LinearToneMapping } from 'three';
import { useGame } from '../stores/game';
import { CameraRig } from './CameraRig';
import { SEATS, planBeats, talkingAt } from './director';
import { newLive, seconds, wake, type Live } from './live';
import { Person } from './Person';
import { soften } from './soften';

const SET = '/models/meeting-set.glb';
useGLTF.preload(SET, false, true);

/** Breathing and blinking need few frames, like stop motion. After a long wait even that ends. */
const IDLE_FRAME = 1000 / 12;
const BLINK_FRAME = 1000 / 24;
const REST_AFTER = 60;

/** Runs first in every frame: sets the time, who is talking, and when the next frame is due. */
function Clock({ live }: { live: Live }) {
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  const [loop] = useState(() => ({ timer: 0, changedAt: 0 }));

  useEffect(() => {
    const motion = matchMedia('(prefers-reduced-motion: reduce)');
    const start = () => {
      live.still = motion.matches;
      live.now = loop.changedAt = seconds();
      wake(live);
      invalidate();
    };
    live.beats = planBeats(useGame.getState(), null, seconds());
    start();
    motion.addEventListener('change', start);
    const unsubscribe = useGame.subscribe((s, before) => {
      if (s.utterance !== before.utterance) live.beats = planBeats(s, before, seconds());
      start();
    });
    return () => {
      motion.removeEventListener('change', start);
      unsubscribe();
      clearTimeout(loop.timer);
    };
  }, [live, loop, invalidate]);

  useFrame(() => {
    live.now = seconds();
    live.talking = talkingAt(live.beats, live.now);
    if (live.talking && !live.still) wake(live, 1.5);
    const isAwake = live.now < live.awakeUntil;
    // Shadows cost as much as the picture and hardly change while people only breathe.
    gl.shadowMap.autoUpdate = isAwake;

    clearTimeout(loop.timer);
    if (isAwake) invalidate();
    else if (live.still) {
      // Nothing moves, but heads turn when the next person talks.
      if (live.beats.some((beat) => live.now < beat.to)) loop.timer = window.setTimeout(invalidate, 250);
    } else if (live.now - loop.changedAt < REST_AFTER) {
      loop.timer = window.setTimeout(invalidate, live.blinking ? BLINK_FRAME : IDLE_FRAME);
    }
    live.blinking = false;
  });
  return null;
}

/** Browsers may drop the WebGL context; it usually returns within moments. If not, give up on the room. */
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
      // The shadows went with the context, and an idle room would not draw them again.
      gl.shadowMap.needsUpdate = true;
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

function Scene({ live, onReady }: { live: Live; onReady: () => void }) {
  const { scene } = useGLTF(SET, false, true);
  const seats = useMemo(() => {
    soften(scene);
    scene.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.receiveShadow = true;
      // The sun comes through the wall as if the set were open there.
      o.castShadow = o.name !== 'shell';
    });
    return SEATS.map((seat) => ({ seat, place: scene.getObjectByName(`seat-${seat}`)! }));
  }, [scene]);
  useEffect(onReady, [onReady]);
  return (
    <>
      <primitive object={scene} />
      {seats.map(({ seat, place }) => (
        <group key={seat} position={place.position} quaternion={place.quaternion}>
          <Person seat={seat} live={live} />
        </group>
      ))}
    </>
  );
}

function Daylight() {
  return (
    <>
      <hemisphereLight args={['#f3f6ff', '#8f7d6d', 2.0]} />
      <directionalLight
        position={[-3.2, 3.6, 2.4]}
        intensity={2.3}
        color="#fff0de"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-radius={4}
        shadow-bias={-0.0005}
        shadow-normalBias={0.012}
      >
        <orthographicCamera attach="shadow-camera" args={[-2.4, 2.4, 2, -2, 0.5, 10]} />
      </directionalLight>
      <directionalLight position={[3, 2, 2.5]} intensity={0.8} color="#dbe6ff" />
    </>
  );
}

function hasWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** The meeting room behind the words. It only shows what the store says and takes no input. Throws if it cannot run. */
export default function Room() {
  const [supported] = useState(hasWebGL);
  const [ready, setReady] = useState(false);
  const [live] = useState(newLive);
  const [onReady] = useState(() => () => setReady(true));
  if (!supported) throw new Error('No WebGL 2');
  return (
    <Canvas
      aria-hidden="true"
      frameloop="demand"
      dpr={[1, 2]}
      shadows="percentage"
      gl={{ alpha: true, antialias: true, toneMapping: LinearToneMapping }}
      style={{ position: 'absolute', inset: 0, pointerEvents: 'none', opacity: ready ? 1 : 0, transition: 'opacity 0.4s' }}
    >
      <Clock live={live} />
      <CameraRig live={live} />
      <ContextGuard />
      <Daylight />
      <Suspense fallback={null}>
        <Scene live={live} onReady={onReady} />
      </Suspense>
    </Canvas>
  );
}
