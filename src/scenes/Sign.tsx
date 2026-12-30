import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import {
  DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3,
} from 'three';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { PIXEL, carve, discard, rope, type Carving } from './carve';
import { ease, wake, type Live } from './live';
import { light } from './shaders/light';

/** From the eye to the sign, in metres. */
const DISTANCE = 7;
const SWING = { stiffness: 95, damping: 9 };
const FALL = { stiffness: 80, damping: 13 };

type Spring = { at: number; speed: number };
function spring(s: Spring, { stiffness, damping }: typeof SWING, delta: number) {
  // Small steps, so that a slow frame cannot throw it off the ropes.
  for (let left = delta; left > 0; left -= 1 / 120) {
    const step = Math.min(left, 1 / 120);
    s.speed += (-stiffness * s.at - damping * s.speed) * step;
    s.at += s.speed * step;
  }
  return s.at;
}

type Plank = Carving & { size: string; hinge: Group; swing: Spring; from: number; lift: number };

function build() {
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.5, 30);
  camera.position.z = DISTANCE;
  const sky = new HemisphereLight();
  const sun = new DirectionalLight();
  sun.position.set(-3, 5, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.radius = 3;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.01;
  Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5, near: 1, far: 20 });
  /** Darkens the forest behind. */
  const veil = new Mesh(new PlaneGeometry(60, 60), new MeshBasicMaterial({ color: '#2a2036', transparent: true, opacity: 0, depthWrite: false }));
  veil.position.z = -4;
  veil.renderOrder = -1;
  const sign = new Group();
  const ropes = new Group();
  sign.add(ropes);
  scene.add(sky, sun, veil, sign);
  return {
    scene, camera, sky, sun, veil, sign, ropes,
    planks: new Map<HTMLElement, Plank>(),
    /** Above the window by this share of its height. */
    fall: { at: 1.3, speed: 0 } as Spring,
    ropeSize: '',
    /** Counts the changes in the page. */
    version: 0,
    builtVersion: -1,
    pointer: new Vector3(),
  };
}

/**
 * The menu as a wooden sign on two ropes. The page lays it out and answers clicks; this gives every `[data-wood]` in it
 * a body. It is a scene of its own, drawn over the forest, so that its light does not depend on where the camera looks.
 */
export function Sign({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const [it] = useState(build);
  const element = useMenu((s) => s.element);

  useEffect(() => {
    if (!element) return;
    const stir = () => {
      wake(live, 1);
      invalidate();
    };
    const change = () => {
      it.version++;
      stir();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') it.pointer.set((e.clientX / innerWidth) * 2 - 1, (e.clientY / innerHeight) * 2 - 1, 0);
      stir();
    };
    const observer = new MutationObserver(change);
    observer.observe(element, { subtree: true, childList: true, characterData: true, attributes: true });
    // Letters painted before the font has arrived are painted again.
    document.fonts.ready.then(change);
    element.addEventListener('scroll', stir);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerdown', stir);
    window.addEventListener('pointerup', stir);
    window.addEventListener('keydown', stir);
    window.addEventListener('keyup', stir);
    change();
    return () => {
      observer.disconnect();
      element.removeEventListener('scroll', stir);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', stir);
      window.removeEventListener('pointerup', stir);
      window.removeEventListener('keydown', stir);
      window.removeEventListener('keyup', stir);
      stir();
    };
  }, [element, it, live, invalidate]);

  const clear = () => {
    for (const plank of it.planks.values()) discard(plank.hinge);
    it.planks.clear();
    for (const one of [...it.ropes.children]) discard(one as Group);
    it.ropeSize = '';
    it.fall = { at: 1.3, speed: 0 };
    (it.veil.material as MeshBasicMaterial).opacity = 0;
  };
  useEffect(() => clear, []);

  /** Gives every piece of the page its plank, in the place the page has it. */
  const follow = (page: HTMLElement, width: number, height: number) => {
    const pieces = [...page.querySelectorAll<HTMLElement>('[data-wood]')].filter((piece) => piece.offsetWidth > 0);
    for (const [piece, plank] of it.planks) {
      if (pieces.includes(piece)) continue;
      discard(plank.hinge);
      it.planks.delete(piece);
    }
    const isChanged = it.version !== it.builtVersion;
    it.builtVersion = it.version;
    let [low, left, right] = [-Infinity, Infinity, -Infinity];
    pieces.forEach((piece, i) => {
      const box = piece.getBoundingClientRect();
      const size = `${Math.round(box.width)} ${Math.round(box.height)}`;
      let plank = it.planks.get(piece);
      if (!plank || isChanged || plank.size !== size) {
        const old = plank;
        const made = carve(piece, i);
        const hinge = old?.hinge ?? new Group();
        if (old) {
          discard(old.group);
          // The acorn slides from where it was.
          if (old.toggle && made.toggle) made.toggle.at = old.toggle.at;
        } else it.sign.add(hinge);
        hinge.add(made.group);
        plank = {
          ...made, size, hinge,
          swing: old?.swing ?? { at: live.still ? 0 : -1.5, speed: 0 },
          from: old?.from ?? live.now + i * 0.035,
          lift: old?.lift ?? 0,
        };
        it.planks.set(piece, plank);
      }
      const isInner = !!piece.parentElement!.closest('[data-wood]');
      const tall = box.height * PIXEL;
      // It hangs from its upper edge.
      plank.hinge.position.set((box.left + box.width / 2 - width / 2) * PIXEL, (height / 2 - box.top) * PIXEL, isInner ? 0.05 : 0);
      plank.group.position.y = -tall / 2;
      if (live.now >= plank.from) spring(plank.swing, SWING, live.delta);
      plank.hinge.rotation.x = live.still ? 0 : plank.swing.at;
      plank.hinge.visible = live.still || live.now >= plank.from;

      const isButton = piece.matches('button, summary');
      const goal = !isButton ? 0 : piece.matches(':active') ? -0.05 : piece.matches(':hover, :focus-visible') ? 0.13 : 0;
      plank.lift = ease(plank.lift, goal, 16, live);
      plank.group.position.z = plank.lift;
      if (plank.toggle) {
        const { toggle } = plank;
        toggle.at = ease(toggle.at, toggle.isOn ? 1 : -1, 14, live);
        toggle.knob.position.x = toggle.at * toggle.reach;
        toggle.knob.rotation.z = -toggle.at * 0.35;
      }
      if (!isInner) {
        low = Math.max(low, box.bottom);
        left = Math.min(left, box.left);
        right = Math.max(right, box.right);
      }
    });
    if (!pieces.length) return;
    // The ropes come from above the window and end below the last plank.
    const above = height * 0.7;
    const length = (low + above + 16) * PIXEL;
    const scrolled = page.scrollHeight;
    const size = `${scrolled} ${height}`;
    if (size !== it.ropeSize) {
      it.ropeSize = size;
      for (const one of [...it.ropes.children]) discard(one as Group);
      const longest = (low + page.scrollTop + above + 16) * PIXEL;
      it.ropes.add(rope(longest), rope(longest));
      it.ropes.userData.length = longest;
    }
    const inset = 13;
    [left + inset, right - inset].forEach((x, i) =>
      it.ropes.children[i].position.set((x - width / 2) * PIXEL, (height / 2 + above) * PIXEL + it.ropes.userData.length - length, -0.06),
    );
  };

  useFrame(({ gl, size }) => {
    const { page, element: root } = useMenu.getState();
    const isOpen = page !== null && root !== null;
    if (!isOpen && it.planks.size === 0) return;
    // In a meeting the picture is small again at once, and there is no room for a farewell.
    if (!isOpen && (live.still || useGame.getState().screen !== 'map' || it.fall.at > 1.2)) return clear();

    const { camera, sign, fall } = it;
    const height = size.height * PIXEL;
    camera.aspect = size.width / size.height;
    camera.fov = 2 * MathUtils.radToDeg(Math.atan(height / 2 / DISTANCE));
    camera.updateProjectionMatrix();

    if (isOpen) {
      follow(root, size.width, size.height);
      if (live.still) fall.at = 0;
      else spring(fall, FALL, live.delta);
    } else {
      fall.speed = Math.max(0, fall.speed) + 14 * live.delta;
      fall.at += fall.speed * live.delta;
      wake(live, 0.3);
    }
    if (Math.abs(fall.at) + Math.abs(fall.speed) > 0.002 || [...it.planks.values()].some(({ swing }) => Math.abs(swing.at) > 0.002)) wake(live, 0.3);
    sign.position.y = fall.at * height;
    // It turns a little towards the pointer.
    const breeze = live.still ? 0 : Math.sin(live.now * 0.9) * 0.008;
    sign.rotation.y = ease(sign.rotation.y, live.still ? 0 : it.pointer.x * 0.05 + breeze, 5, live);
    sign.rotation.x = ease(sign.rotation.x, live.still ? 0 : it.pointer.y * 0.03, 5, live);
    const veil = it.veil.material as MeshBasicMaterial;
    veil.opacity = ease(veil.opacity, isOpen ? 0.5 : 0, 9, live);

    it.sun.color.copy(light.sun);
    it.sun.intensity = 2.3;
    it.sky.color.copy(light.shade);
    it.sky.groundColor.copy(light.bounce);
    it.sky.intensity = 1.9;

    const { autoClear } = gl;
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(it.scene, camera);
    gl.autoClear = autoClear;
  }, 2);
  return null;
}

/** Draws the forest when `Glow` does not: with `Sign` mounted, React Three Fiber leaves the drawing to us. */
export function Plain() {
  useFrame(({ gl, scene, camera }) => gl.render(scene, camera), 1);
  return null;
}
