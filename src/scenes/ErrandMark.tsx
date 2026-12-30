import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MeshBasicMaterial, type Group } from 'three';
import { folk } from '../game/content';
import { findErrand, seatOf, spotOf } from '../game/errands';
import { errandSpeech, offerOf, useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { messageSpeech } from '../stores/messages';
import { handoverSpeech } from '../stores/promises';
import { strollPartner } from '../stores/stroll';
import { useWorld } from '../stores/world';
import forest from './forest.json';
import { seconds, wake, type Live } from './live';
import { placeOf } from './Neighbour';
import { heightAt } from './walk';

/** Where a neighbour or somebody at the table is, and how high a sign over their head hangs. */
export function overHead(id: string) {
  const seat = seatOf(id);
  if (seat) {
    const [x, z] = forest.seats[{ left: 0, middle: 1, right: 2 }[seat]];
    return { x, z, y: forest.floor + 1.65 };
  }
  const { x, z } = placeOf(folk.find((one) => one.id === id)!.animal);
  return { x, z, y: Math.max(0, heightAt(x, z)) + 1.6 };
}

/** Whoever talks to you about an errand or a message, hands you what you have promised or asks you for a walk, if you stand beside them. */
export function errandPartner(near: string | null) {
  const speech = errandSpeech(useErrands.getState().errand) ?? handoverSpeech() ?? messageSpeech();
  const who = speech?.who ?? strollPartner();
  if (!who || spotOf(who) !== near) return null;
  const { x, z } = overHead(who);
  return { x, z };
}

/** The sides of the parcel, each in its own light: +x, -x, top, bottom, +z, -z. */
const PAPER = ['#d9ad78', '#b98a5c', '#efcd98', '#8d6748', '#cb9c69', '#a97c53'];
const STRING = '#ffd873';

/** A small parcel in the air: over the one who gets what you carry, and smaller over a neighbour who has something for you. */
export function ErrandMark({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const errand = useErrands((s) => s.errand);
  const away = useErrands((s) => s.away);
  const isFull = useErrands((s) => s.isFull);
  const progress = useGame((s) => s.progress);
  const target = errand ? (errand.step === 'offered' ? null : findErrand(errand.id).to) : null;
  const marks = useMemo(() => (errand ? (target ? [target] : []) : folk.map(({ id }) => id).filter(offerOf)), [errand, target, away, isFull, progress]);

  useEffect(
    () =>
      useErrands.subscribe(({ errand }) => {
        const speech = errandSpeech(errand);
        const seat = speech && seatOf(speech.who);
        // Without sound, the text tells how long somebody at the table talks. The neighbours see to it themselves.
        if (speech && seat) {
          const from = seconds();
          live.beats = [{ voice: seat, from, to: from + 0.5 + speech.text.length * 0.064 }];
        }
        wake(live, 4);
        invalidate();
      }),
    [live, invalidate],
  );
  return marks.map((id, i) => <Parcel key={id} id={id} index={i} isYours={!!target} live={live} />);
}

function Parcel({ id, index, isYours, live }: { id: string; index: number; isYours: boolean; live: Live }) {
  const group = useRef<Group>(null);
  const paper = useMemo(() => PAPER.map((color) => new MeshBasicMaterial({ color })), []);
  const light = useMemo(() => {
    const result = new MeshBasicMaterial({ color: STRING });
    result.color.multiplyScalar(1.3);
    return result;
  }, []);
  useEffect(() => () => [...paper, light].forEach((one) => one.dispose()), [paper, light]);
  useFrame(() => {
    const { near, mode } = useWorld.getState();
    group.current!.visible = mode === 'walking' && useGame.getState().screen === 'map' && near !== spotOf(id);
    // The neighbours do not always stay where they live.
    const { x, y, z } = overHead(id);
    group.current!.position.set(x, y + (live.still ? 0 : Math.sin(live.now * 2 + index) * 0.06), z);
    group.current!.rotation.y = live.still ? 0.5 : live.now * 0.8;
  });
  return (
    <group ref={group} scale={isYours ? 1 : 0.7}>
      <mesh material={paper}>
        <boxGeometry args={[0.3, 0.2, 0.24]} />
      </mesh>
      <mesh material={light}>
        <boxGeometry args={[0.04, 0.21, 0.25]} />
      </mesh>
      <mesh material={light}>
        <boxGeometry args={[0.31, 0.21, 0.04]} />
      </mesh>
      {isYours && (
        <mesh material={light} position-y={-0.24} scale={[1, 1.5, 1]}>
          <octahedronGeometry args={[0.06]} />
        </mesh>
      )}
    </group>
  );
}
