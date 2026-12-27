import { useFrame } from '@react-three/fiber';
import { useRef } from 'react';
import type { Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { placePosition, spotCenter } from '../lesson/layout';
import { SPOTS, sameSpot, type Spot } from '../lesson/words';
import { useLesson } from '../stores/lesson';
import { live } from './live';

/** Rings on every place the held object can go. */
export function Markers() {
  const holding = useLesson((s) => s.held !== null);
  return holding && SPOTS.map((spot) => <Marker key={`${spot.prep} ${spot.anchor}`} spot={spot} />);
}

function Marker({ spot }: { spot: Spot }) {
  const hovered = useLesson((s) => sameSpot(s.hover, spot));
  const held = useLesson((s) => s.held);
  // The chosen marker moves to the exact slot the held object will land in.
  const [x, floor, z] = hovered && held ? placePosition(held, spot) : spotCenter(spot);
  // The box floor hides behind the front wall; its ring floats in the opening instead.
  const y = spot.prep === 'in' && !hovered ? 0.24 : floor;
  return (
    <group position={[x, y + 0.012, z]} rotation-x={-Math.PI / 2} scale={hovered ? 1.35 : 1}>
      {/* Seen through furniture, so that "in" and "under" can be found too. */}
      <mesh renderOrder={2}>
        <ringGeometry args={[0.1, 0.13, 40]} />
        <meshBasicMaterial color="#fff" transparent opacity={hovered ? 0.35 : 0.5} depthTest={false} depthWrite={false} />
      </mesh>
      <mesh renderOrder={1}>
        <circleGeometry args={[0.13, 40]} />
        <meshBasicMaterial color="#fff" transparent opacity={hovered ? 0.75 : 0.2} depthWrite={false} />
      </mesh>
    </group>
  );
}

const RIPPLE = 0.8;

/** One soft ring spreading from the object that landed in the right place. */
export function Ripple() {
  const ring = useRef<Mesh<RingGeometry, MeshBasicMaterial>>(null);
  const age = useRef(RIPPLE);
  useFrame(({ invalidate }, delta) => {
    const mesh = ring.current!;
    if (live.landed) {
      mesh.position.copy(live.landed).y += 0.014;
      live.landed = null;
      age.current = 0;
    }
    const t = (age.current += Math.min(delta, 1 / 20)) / RIPPLE;
    mesh.visible = t < 1;
    if (t >= 1) return;
    // Stays within the box walls and the chair seat.
    mesh.scale.setScalar(0.14 + 0.18 * (1 - (1 - t) ** 3));
    mesh.material.opacity = 0.85 * (1 - t) ** 1.5;
    invalidate();
  });
  return (
    <mesh ref={ring} rotation-x={-Math.PI / 2} visible={false}>
      <ringGeometry args={[0.86, 1, 56]} />
      <meshBasicMaterial color="#fff" transparent depthWrite={false} />
    </mesh>
  );
}
