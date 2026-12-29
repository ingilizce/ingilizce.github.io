import { useGLTF } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Color, Fog, InstancedMesh, Matrix4, Mesh, Quaternion, Vector3, type DirectionalLight, type HemisphereLight } from 'three';
import forest from './forest.json';
import type { Live } from './live';
import { light } from './shaders/light';
import { paintScene, paints } from './shaders/paint';
import { makeSky } from './shaders/sky';
import { makeWater } from './shaders/water';

const LAND = '/models/forest.glb';
const PLANTS = '/models/plants.glb';
useGLTF.preload(LAND, false, true);
useGLTF.preload(PLANTS, false, true);

type Spot = number[];
const crowns = { flame: ['#b9b43c', '#dcc548', '#a3ad38', '#e6b43c'], cloud: ['#c9bd4c', '#f0b7a4', '#b5b548'] };

/** Which meshes stand on each kind of spot, and how they are painted. */
const KINDS: { spots: keyof typeof forest.plants; mesh: string; paint: keyof typeof paints; tints?: string[]; shadow?: boolean }[] = [
  { spots: 'flame', mesh: 'flame-trunk', paint: 'rock', shadow: true },
  { spots: 'flame', mesh: 'flame-crown', paint: 'leaf', tints: crowns.flame, shadow: true },
  { spots: 'cloud', mesh: 'cloud-trunk', paint: 'rock', shadow: true },
  { spots: 'cloud', mesh: 'cloud-crown', paint: 'leaf', tints: crowns.cloud, shadow: true },
  { spots: 'tuft', mesh: 'tuft', paint: 'grass', shadow: true },
  { spots: 'sprig', mesh: 'sprig', paint: 'grass' },
  { spots: 'tulip', mesh: 'tulip', paint: 'grass', shadow: true },
  { spots: 'lily-flower', mesh: 'lily-flower', paint: 'grass', shadow: true },
  { spots: 'daisy', mesh: 'daisy', paint: 'grass' },
  { spots: 'rock', mesh: 'rock', paint: 'rock', shadow: true },
  { spots: 'pebble', mesh: 'pebble', paint: 'rock', shadow: true },
  { spots: 'lily', mesh: 'lily', paint: 'rock' },
];

const UP = new Vector3(0, 1, 0);

function plant(source: Mesh, spots: Spot[], kind: (typeof KINDS)[number]) {
  const mesh = new InstancedMesh(source.geometry, paints[kind.paint], spots.length);
  const matrix = new Matrix4();
  const local = source.matrixWorld;
  spots.forEach(([x, z, y, turn, scale], i) => {
    matrix.compose(new Vector3(x, y - 0.02, z), new Quaternion().setFromAxisAngle(UP, turn), new Vector3(scale, scale, scale));
    mesh.setMatrixAt(i, matrix.multiply(local));
    if (kind.tints) mesh.setColorAt(i, new Color(kind.tints[i % kind.tints.length]));
  });
  mesh.castShadow = !!kind.shadow;
  mesh.receiveShadow = true;
  mesh.computeBoundingSphere();
  return mesh;
}

/** Everything that stands still: island, plants, water and sky. */
export function Land() {
  const land = useGLTF(LAND, false, true).scene;
  const plants = useGLTF(PLANTS, false, true).scene;
  const parts = useMemo(() => {
    paintScene(land);
    // The basket has its own place on the rope.
    land.getObjectByName('basket')!.visible = false;
    plants.updateMatrixWorld(true);
    return KINDS.map((kind) => plant(plants.getObjectByName(kind.mesh) as Mesh, forest.plants[kind.spots], kind));
  }, [land, plants]);
  useEffect(() => () => parts.forEach((mesh) => mesh.dispose()), [parts]);
  const water = useMemo(makeWater, []);
  const sky = useMemo(makeSky, []);
  return (
    <>
      <primitive object={land} />
      {parts.map((mesh, i) => (
        <primitive key={i} object={mesh} />
      ))}
      <mesh material={water} rotation-x={-Math.PI / 2} renderOrder={1}>
        <planeGeometry args={[240, 240]} />
      </mesh>
      <mesh material={sky} frustumCulled={false} renderOrder={-1}>
        <sphereGeometry args={[50, 32, 24]} />
      </mesh>
    </>
  );
}

const [HILL, SHORE] = forest.rope.ends.map(([x, y, z]) => new Vector3(x, y, z));
const RIDE = 26;

/** The Nut Express on a test run: up and down the rope, with a pause at each end. */
export function Rope({ live }: { live: Live }) {
  const land = useGLTF(LAND, false, true).scene;
  const basket = useMemo(() => {
    const copy = (land.getObjectByName('basket') as Mesh).clone();
    copy.material = paints.wood;
    copy.visible = copy.castShadow = true;
    copy.rotation.y = Math.atan2(HILL.z - SHORE.z, SHORE.x - HILL.x);
    return copy;
  }, [land]);
  useFrame(() => {
    const beat = live.still ? 0.3 : Math.abs(((live.now / RIDE) % 2) - 1);
    const t = 0.05 + 0.9 * Math.min(1, Math.max(0, beat * 1.2 - 0.1)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, beat * 1.2 - 0.1)));
    basket.position.lerpVectors(HILL, SHORE, t);
    basket.position.y -= forest.rope.sag * 4 * t * (1 - t);
    basket.rotation.z = live.still ? 0 : Math.sin(live.now * 1.6) * 0.06;
  });
  return <primitive object={basket} />;
}

const SUN = new Vector3(-6.5, 9, 6);
const REACH = 13;

/** Sun and sky light. The shadow map follows `focus`, in steps of its own pixels so that shadows do not crawl. */
export function Daylight({ focus: read }: { focus: () => Vector3 }) {
  const sun = useRef<DirectionalLight>(null);
  const sky = useRef<HemisphereLight>(null);
  const fog = useMemo(() => new Fog(light.low, 30, 110), []);
  useFrame(() => {
    const focus = read();
    const texel = (REACH * 2) / 2048;
    const s = sun.current!;
    s.target.position.set(Math.round(focus.x / texel) * texel, 0, Math.round(focus.z / texel) * texel);
    s.position.copy(s.target.position).addScaledVector(SUN, 2);
    s.target.updateMatrixWorld();
    s.color.copy(light.sun);
    s.intensity = light.sunPower;
    sky.current!.color.copy(light.shade);
    sky.current!.groundColor.copy(light.bounce);
    sky.current!.intensity = light.shadePower;
    fog.color.copy(light.low);
  });
  return (
    <>
      <primitive object={fog} attach="fog" />
      <hemisphereLight ref={sky} />
      <directionalLight ref={sun} castShadow shadow-mapSize={[2048, 2048]} shadow-radius={3} shadow-bias={-0.0004} shadow-normalBias={0.03}>
        <orthographicCamera attach="shadow-camera" args={[-REACH, REACH, REACH, -REACH, 1, 50]} />
      </directionalLight>
    </>
  );
}
