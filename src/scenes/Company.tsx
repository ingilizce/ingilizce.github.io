import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef, useState } from 'react';
import { MeshBasicMaterial, Vector3, type Mesh } from 'three';
import { useStroll } from '../stores/stroll';
import { createEscort } from './escort';
import { wake, type Live } from './live';
import { heightAt } from './walk';

const probe = new Vector3();

/** Moves the neighbours: beside you on a walk, and home again afterwards. A small light shows where the walk goes. */
export function Company({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const [escort] = useState(() => createEscort(live));
  const mark = useRef<Mesh>(null);
  const material = useMemo(() => {
    const result = new MeshBasicMaterial({ color: '#ffd873' });
    result.color.multiplyScalar(1.3);
    return result;
  }, []);
  useEffect(() => () => material.dispose(), [material]);
  useEffect(
    () =>
      useStroll.subscribe(({ now }, before) => {
        escort.change(now, before.now);
        wake(live, 4);
        invalidate();
      }),
    [escort, live, invalidate],
  );
  useFrame(({ camera }) => {
    /** Whether something at this place would be in the picture, with a little room around it. */
    const isInSight = (x: number, z: number) => {
      probe.set(x, heightAt(x, z) + 0.6, z).project(camera);
      return probe.z < 1 && Math.abs(probe.x) < 1.2 && Math.abs(probe.y) < 1.4;
    };
    const end = escort.frame(isInSight);
    mark.current!.visible = !!end;
    if (!end) return;
    mark.current!.position.set(end.x, heightAt(end.x, end.z) + 1.5 + (live.still ? 0 : Math.sin(live.now * 2) * 0.07), end.z);
    mark.current!.rotation.y = live.still ? 0 : live.now;
  });
  return (
    <mesh ref={mark} material={material} scale={[1, 1.5, 1]} visible={false}>
      <octahedronGeometry args={[0.09]} />
    </mesh>
  );
}
