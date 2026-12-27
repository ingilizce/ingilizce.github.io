import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Component, Suspense, useEffect, useLayoutEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { NeutralToneMapping, type PerspectiveCamera } from 'three';
import { ANCHORS, MOVABLES } from '../lesson/words';
import { useLesson } from '../stores/lesson';
import { Ripple, Markers } from './Effects';
import { frameRoom } from './framing';
import { live } from './live';
import { Furniture, Ghost, Toy, isLively } from './Toys';
import { usePointer } from './usePointer';

function CameraRig() {
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useLayoutEffect(() => {
    frameRoom(camera, size);
    invalidate();
  }, [camera, size, invalidate]);
  return null;
}

/** Any store change starts an animation; `awake` keeps rendering until it has surely ended. */
const AWAKE = 2.4;
function Heartbeat() {
  const invalidate = useThree((s) => s.invalidate);
  const [timer] = useState(() => ({ awake: AWAKE }));
  useEffect(
    () =>
      useLesson.subscribe((s, before) => {
        // Hop on any tap, whether it came from the canvas, a button or "repeat".
        if (s.utterance !== before.utterance && s.focused && s.utterance?.text === s.focused) live.sinceTap[s.focused] = 0;
        timer.awake = AWAKE;
        invalidate();
      }),
    [invalidate, timer],
  );
  useFrame((_, delta) => {
    timer.awake -= Math.min(delta, 1 / 20);
    if (timer.awake > 0 || isLively()) invalidate();
  });
  return null;
}

/** Browsers may drop the WebGL context; it usually returns within moments. If not, give up on the room. */
const CONTEXT_GRACE = 4000;
function ContextGuard() {
  const canvas = useThree((s) => s.gl.domElement);
  const invalidate = useThree((s) => s.invalidate);
  const [lost, setLost] = useState(false);
  useEffect(() => {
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
  }, [canvas, invalidate]);
  if (lost) throw new Error('WebGL context lost');
  return null;
}

function Scene({ onReady }: { onReady: () => void }) {
  usePointer();
  useEffect(onReady, [onReady]);
  return (
    <>
      {ANCHORS.map((noun) => (
        <Furniture key={noun} noun={noun} />
      ))}
      {MOVABLES.map((noun) => (
        <Toy key={noun} noun={noun} />
      ))}
      <Ghost />
      <Markers />
      <Ripple />
      <Heartbeat />
    </>
  );
}

function Daylight() {
  return (
    <>
      <hemisphereLight args={['#fffaf0', '#a9e2cf', 2.4]} />
      <directionalLight
        position={[-2.6, 5.2, 3.4]}
        intensity={2.6}
        color="#fff1dc"
        castShadow
        shadow-mapSize={[1024, 1024]}
        shadow-radius={5}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
      >
        <orthographicCamera attach="shadow-camera" args={[-2.8, 2.8, 2.4, -2.4, 0.5, 12]} />
      </directionalLight>
      {/* The page colour shows through the canvas; the floor is nothing but its shadows. */}
      <mesh rotation-x={-Math.PI / 2} receiveShadow>
        <planeGeometry args={[14, 14]} />
        <shadowMaterial color="#0c5a47" opacity={0.34} />
      </mesh>
    </>
  );
}

const NOTE: CSSProperties = {
  position: 'absolute',
  insetInline: '1.5rem',
  top: '34%',
  margin: '0 auto',
  maxWidth: '26rem',
  textAlign: 'center',
  color: '#10231d',
  fontWeight: 600,
  lineHeight: 1.45,
};
const Unavailable = () => (
  <p role="status" style={NOTE}>
    3B oda bu cihazda açılamadı. Derse aşağıdan devam edebilirsin.
  </p>
);

class RoomBoundary extends Component<{ onFail?: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() {
    this.props.onFail?.();
  }
  render() {
    return this.state.failed ? <Unavailable /> : this.props.children;
  }
}

function hasWebGL() {
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return !!gl;
}

/** `onFail` reports a room that broke after starting, so the UI can offer its own controls. */
export default function Room({ onFail }: { onFail?: () => void }) {
  const [supported] = useState(hasWebGL);
  const [ready, setReady] = useState(false);
  const [onReady] = useState(() => () => setReady(true));
  if (!supported) return <Unavailable />;
  return (
    <RoomBoundary onFail={onFail}>
      <Canvas
        aria-hidden="true"
        frameloop="demand"
        dpr={[1, 2]}
        shadows="percentage"
        gl={{ alpha: true, antialias: true, toneMapping: NeutralToneMapping }}
        style={{ position: 'absolute', inset: 0, touchAction: 'none', opacity: ready ? 1 : 0, transition: 'opacity 0.4s' }}
      >
        <CameraRig />
        <ContextGuard />
        <Daylight />
        <Suspense fallback={null}>
          <Scene onReady={onReady} />
        </Suspense>
      </Canvas>
      {!ready && (
        <p role="status" style={NOTE}>
          Oda hazırlanıyor…
        </p>
      )}
    </RoomBoundary>
  );
}
