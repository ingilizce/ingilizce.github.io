import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, InstancedMesh, Matrix4, Quaternion, Vector3, type Group, type Mesh } from 'three';
import { diaryKey, peopleAt, scenesAt } from '../game/overhear';
import { useGame } from '../stores/game';
import { useOverhear } from '../stores/overhear';
import { useWorld } from '../stores/world';
import { bushes } from './hideouts';
import { ease, type Live } from './live';
import { areHome } from './Neighbour';
import { paints } from './shaders/paint';
import { heightAt } from './walk';

/** A crown begins this high above the root of its tree; a shrub has no trunk. */
const CROWN = 1.69;
const SUNK = 0.08;
const GREENS = ['#a9b83a', '#97ab36', '#b7bd45'];
const UP = new Vector3(0, 1, 0);
/** Seen this far away, in metres. */
const SEEN = 16;

function plantBushes(crown: Mesh) {
  const shrubs = bushes.flatMap((bush) => bush.shrubs);
  const mesh = new InstancedMesh(crown.geometry, paints.leaf, shrubs.length);
  const matrix = new Matrix4();
  shrubs.forEach(({ x, z, size }, i) => {
    matrix.compose(new Vector3(x, heightAt(x, z) - CROWN * size - SUNK, z), new Quaternion().setFromAxisAngle(UP, i * 2.1), new Vector3(size, size, size));
    mesh.setMatrixAt(i, matrix.multiply(crown.matrixWorld));
    mesh.setColorAt(i, new Color(GREENS[i % GREENS.length]));
  });
  mesh.castShadow = mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

const isUnheard = (place: string) => {
  const { diary } = useGame.getState().progress;
  return scenesAt(place).some((scene) => !diary[diaryKey(scene)]);
};

/** The bushes you can hide behind. Three dots over one mean that there is something new to hear. */
export function Bushes({ live }: { live: Live }) {
  const plants = useGLTF('/models/plants.glb', false, true).scene;
  const mesh = useMemo(() => {
    plants.updateMatrixWorld(true);
    return plantBushes(plants.getObjectByName('cloud-crown') as Mesh);
  }, [plants]);
  useEffect(() => () => void mesh.dispose(), [mesh]);
  const dots = useRef<Group>(null);
  useFrame(() => {
    const isWalking = useWorld.getState().mode === 'walking' && useGame.getState().screen === 'map' && !useOverhear.getState().now;
    dots.current!.children.forEach((group, i) => {
      const { middle, place } = bushes[i];
      const isNear = Math.hypot(live.you.at.x - middle.x, live.you.at.z - middle.z) < SEEN;
      const size = ease(group.scale.x, isWalking && isNear && isUnheard(place) && areHome(peopleAt(place)) ? 1 : 0.001, 7, live);
      group.visible = size > 0.01;
      group.scale.setScalar(size);
      // One after the other, like somebody typing.
      group.children.forEach((dot, k) => (dot.position.y = live.still ? 0 : Math.max(0, Math.sin(live.now * 3 - k * 0.7)) * 0.06));
    });
  });
  return (
    <>
      <primitive object={mesh} />
      <group ref={dots}>
        {bushes.map(({ id, middle: { x, z } }) => (
          <group key={id} position={[x, heightAt(x, z) + 1.05, z]} scale={0.001}>
            {[-1, 0, 1].map((k) => (
              <mesh key={k} position-x={k * 0.14}>
                <icosahedronGeometry args={[0.045, 1]} />
                <meshBasicMaterial color="#fff3cf" />
              </mesh>
            ))}
          </group>
        ))}
      </group>
    </>
  );
}
