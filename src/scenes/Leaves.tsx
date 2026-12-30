import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { MeshBasicMaterial, type Group } from 'three';
import { keywords } from '../game/content';
import { useGame } from '../stores/game';
import { useWorld } from '../stores/world';
import { leafGeometry } from './leaf';
import { ease, type Live } from './live';
import { heightAt } from './walk';

/** Seen this far away, in metres; beyond that they would be hints, not finds. */
const SEEN = 16;

const spots = keywords.map(({ id, at: [x, z] }) => ({ id, x, z, y: heightAt(x, z) + 0.62 }));

export const leavesLeft = () => {
  const found = useGame.getState().progress.keywords;
  return spots.filter(({ id }) => !found[id]);
};

/** A keyword floats on each glowing leaf until you walk into it. Then the leaf flies to you. */
export function Leaves({ live }: { live: Live }) {
  const group = useRef<Group>(null);
  const geometry = useMemo(() => leafGeometry(0.42, '#ffd873'), []);
  const material = useMemo(() => {
    const result = new MeshBasicMaterial({ vertexColors: true });
    result.color.multiplyScalar(1.25);
    return result;
  }, []);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    const found = useGame.getState().progress.keywords;
    const isWalking = useWorld.getState().mode === 'walking' && useGame.getState().screen === 'map';
    group.current!.children.forEach((leaf, i) => {
      const { id, x, y, z } = spots[i];
      const { at } = live.you;
      const isNear = isWalking && Math.hypot(at.x - x, at.z - z) < SEEN;
      const size = ease(leaf.scale.x, isNear && !found[id] ? 1 : 0.001, 7, live);
      leaf.visible = size > 0.01;
      leaf.scale.setScalar(size);
      if (!leaf.visible) return;
      const t = live.still ? 0 : live.now + i;
      if (found[id]) leaf.position.lerp(live.you.head, live.still ? 1 : 1 - Math.exp(-6 * live.delta));
      else leaf.position.set(x, y + Math.sin(t * 1.8) * 0.06, z);
      leaf.rotation.set(0, t * 1.1, Math.sin(t * 0.9) * 0.18 + 0.25);
    });
  });
  return (
    <group ref={group}>
      {spots.map(({ id, x, y, z }) => (
        <mesh key={id} geometry={geometry} material={material} position={[x, y, z]} scale={0.001} />
      ))}
    </group>
  );
}
