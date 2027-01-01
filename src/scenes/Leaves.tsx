import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, MeshBasicMaterial, Vector3, type Group } from 'three';
import { keywords } from '../game/content';
import { COLOURS, places } from '../game/leaves';
import type { Keyword } from '../game/schema';
import { useGame } from '../stores/game';
import { useWords } from '../stores/words';
import { useWorld } from '../stores/world';
import { leafGeometry } from './leaf';
import { ease, type Live } from './live';
import { heightAt } from './walk';

/** Seen this far away, in metres; beyond that they would be hints, not finds. */
const SEEN = 16;

const spots = places.map(({ at: [x, z] }) => ({ x, z, y: heightAt(x, z) + 0.62 }));

/** The leaves in the forest now, and where they are. */
export const leavesOut = () => useWords.getState().leaves.map(({ word, place }) => ({ id: word, ...spots[place] }));

const goal = new Vector3();

/** The colour of a type, as bright as it gets without losing its hue: these leaves glow. */
function glowing(kind: Keyword['kind']) {
  const color = new Color(COLOURS[kind]);
  return new MeshBasicMaterial({ vertexColors: true, color: color.multiplyScalar(1.1 / Math.max(color.r, color.g, color.b)) });
}

/**
 * A keyword floats on each glowing leaf until you walk into it. You hold the leaf up while you learn it; then it flies
 * to you, or back. There is one mesh for every keyword, so a leaf can still fly to you while the next one grows.
 */
export function Leaves({ live }: { live: Live }) {
  const group = useRef<Group>(null);
  const geometry = useMemo(() => leafGeometry(0.42, '#fff'), []);
  const materials = useMemo(() => new Map((Object.keys(COLOURS) as Keyword['kind'][]).map((kind) => [kind, glowing(kind)])), []);
  useEffect(
    () => () => {
      geometry.dispose();
      materials.forEach((material) => material.dispose());
    },
    [geometry, materials],
  );
  useFrame(() => {
    const { find, leaves } = useWords.getState();
    const isWalking = useWorld.getState().mode === 'walking' && useGame.getState().screen === 'map';
    group.current!.children.forEach((leaf, i) => {
      const { id } = keywords[i];
      const out = leaves.find(({ word }) => word === id);
      const spot = out && spots[out.place];
      const { at } = live.you;
      const isNear = isWalking && !!spot && Math.hypot(at.x - spot.x, at.z - spot.z) < SEEN;
      // A new leaf grows at its place; it does not fly there from where this keyword was last.
      if (spot && !leaf.visible) leaf.position.set(spot.x, spot.y, spot.z);
      const size = ease(leaf.scale.x, isNear ? 1 : 0.001, 7, live);
      leaf.visible = size > 0.01;
      leaf.scale.setScalar(size);
      if (!leaf.visible) return;
      const t = live.still ? 0 : live.now + i;
      const bob = Math.sin(t * 1.8) * 0.06;
      if (!spot) goal.copy(live.you.head);
      else if (id === find?.word) goal.copy(live.you.head).setY(live.you.head.y + 0.75 + bob);
      else goal.set(spot.x, spot.y + bob, spot.z);
      leaf.position.lerp(goal, live.still ? 1 : 1 - Math.exp(-6 * live.delta));
      leaf.rotation.set(0, t * 1.1, Math.sin(t * 0.9) * 0.18 + 0.25);
    });
  });
  return (
    <group ref={group}>
      {keywords.map(({ id, kind }) => (
        <mesh key={id} geometry={geometry} material={materials.get(kind)} visible={false} scale={0.001} />
      ))}
    </group>
  );
}
