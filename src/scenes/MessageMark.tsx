import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MeshBasicMaterial, type Group } from 'three';
import { folk } from '../game/content';
import { spotOf } from '../game/errands';
import { findMessage } from '../game/messages';
import { useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { messageFrom, messageLine, sceneLine, useMessages } from '../stores/messages';
import { useSpoken } from '../stores/spoken';
import { useWorld } from '../stores/world';
import { planLine } from './director';
import { overHead } from './ErrandMark';
import { seconds, wake, type Live } from './live';

/** The sides of the envelope, each in its own light, as on a parcel: +x, -x, top, bottom, +z, -z. */
const PAPER = ['#cfd6c4', '#aab3a4', '#fff8e4', '#8f9a90', '#f4ecd4', '#e2dac2'];
const FOLD = '#b7a98a';
const SEAL = '#c4472f';

/** An envelope in the air: over the one who has to hear your message, and smaller over a neighbour who has one for you. */
export function MessageMark({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const message = useMessages((s) => s.message);
  const away = useMessages((s) => s.away);
  const errand = useErrands((s) => s.errand);
  const isFull = useErrands((s) => s.isFull);
  const progress = useGame((s) => s.progress);
  const target = message ? (message.step === 'offered' ? null : findMessage(message.id).to) : null;
  const marks = useMemo(
    () => (message ? (target ? [target] : []) : folk.map(({ id }) => id).filter(messageFrom)),
    [message, target, away, errand, isFull, progress],
  );

  useEffect(
    () =>
      useSpoken.subscribe(({ parts }, before) => {
        const line = parts !== before.parts && parts.length ? (messageLine() ?? sceneLine()) : null;
        if (!line) return;
        // Without sound, the text tells how long somebody at the table talks. The neighbours see to it themselves.
        live.beats = planLine(line, seconds());
        wake(live, 4);
        invalidate();
      }),
    [live, invalidate],
  );
  // A step or a turned-down message changes what hangs in the air and how somebody looks.
  useEffect(() => {
    wake(live, 4);
    invalidate();
  }, [message, away, live, invalidate]);
  return marks.map((id, i) => <Envelope key={id} id={id} index={i} isYours={!!target} live={live} />);
}

function Envelope({ id, index, isYours, live }: { id: string; index: number; isYours: boolean; live: Live }) {
  const group = useRef<Group>(null);
  const paper = useMemo(() => PAPER.map((color) => new MeshBasicMaterial({ color })), []);
  const [fold, seal] = useMemo(() => [FOLD, SEAL].map((color) => new MeshBasicMaterial({ color })), []);
  useEffect(() => () => [...paper, fold, seal].forEach((one) => one.dispose()), [paper, fold, seal]);
  useFrame(() => {
    const { near, mode } = useWorld.getState();
    group.current!.visible = mode === 'walking' && useGame.getState().screen === 'map' && near !== spotOf(id);
    // The neighbours do not always stay where they live.
    const { x, y, z } = overHead(id);
    group.current!.position.set(x, y + (live.still ? 0 : Math.sin(live.now * 2 + index) * 0.06), z);
    group.current!.rotation.y = live.still ? 0.5 : live.now * 0.8;
  });
  return (
    <group ref={group} scale={isYours ? 1 : 0.75}>
      <mesh material={paper}>
        <boxGeometry args={[0.36, 0.24, 0.04]} />
      </mesh>
      {/* It turns, so both sides have a flap and a seal. */}
      {[1, -1].map((side) => (
        <group key={side} position-z={side * 0.022} rotation-y={side === 1 ? 0 : Math.PI}>
          {[1, -1].map((half) => (
            <mesh key={half} material={fold} position={[half * 0.09, 0.055, 0]} rotation-z={half * 0.62}>
              <boxGeometry args={[0.215, 0.016, 0.008]} />
            </mesh>
          ))}
          <mesh material={seal} position-z={0.004} rotation-x={Math.PI / 2}>
            <cylinderGeometry args={[0.034, 0.034, 0.014, 7]} />
          </mesh>
        </group>
      ))}
      {isYours && (
        <mesh material={seal} position-y={-0.24} scale={[1, 1.5, 1]}>
          <octahedronGeometry args={[0.06]} />
        </mesh>
      )}
    </group>
  );
}
