import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useState } from 'react';
import {
  DirectionalLight, Group, HemisphereLight, MathUtils, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene, Vector3,
} from 'three';
import { fitOf } from '../components/useFit';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu } from '../stores/menu';
import { isPadUsed } from '../stores/pad';
import { NARROW, PIXEL, carve, discard, measure, post, rope, scale, type Carving } from './carve';
import { ease, wake, type Live } from './live';
import { light } from './shaders/light';

/** From the eye to the sign, in metres. */
const DISTANCE = 7;
const SWING = { stiffness: 95, damping: 9 };
const FALL = { stiffness: 80, damping: 13 };
const SWAY = { stiffness: 40, damping: 3.5 };
/** How far the bar is pulled up while the menu is open. */
const RISE = 1.4;
/** In pixels of the design: how far above the picture things are tied, and from the end of a plank to its nail. */
const ABOVE = 60;
const NAIL = 13;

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

type Plank = Carving & {
  /** What the page showed when it was made. */
  look: string;
  /** Turns around the point it hangs from. */
  hinge: Group;
  ropes: Group;
  ropeLength: number;
  swing: Spring;
  from: number;
  lift: number;
};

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
  /** Darkens the forest behind the menu. */
  const veil = new Mesh(new PlaneGeometry(60, 60), new MeshBasicMaterial({ color: '#2a2036', transparent: true, opacity: 0, depthWrite: false }));
  veil.position.z = -4;
  veil.renderOrder = -1;
  /** The menu, and what hangs at the top of the screen. */
  const [sign, bar, ropes] = [new Group(), new Group(), new Group()];
  sign.add(ropes);
  scene.add(sky, sun, veil, sign, bar);
  return {
    scene, camera, sky, sun, veil, sign, bar, ropes,
    signPlanks: new Map<HTMLElement, Plank>(),
    barPlanks: new Map<HTMLElement, Plank>(),
    /** Above the window by this share of its height. */
    fall: { at: 1.3, speed: 0 } as Spring,
    /** The same for the bar, in metres. */
    rise: { at: RISE, speed: 0 } as Spring,
    ropeLength: 0,
    /** Counts the changes in the page. */
    version: 1,
    seen: new Map<HTMLElement, { version: number; look: string }>(),
    pointer: new Vector3(),
  };
}

/** Words, state and size of a piece. A different look needs a new plank. */
const lookOf = (piece: HTMLElement) => `${piece.offsetWidth} ${piece.offsetHeight} ${fitOf(piece)} ${document.fonts.status} ${piece.outerHTML.replaceAll(' data-carved=""', '')}`;
const isInside = (piece: HTMLElement) => !!piece.parentElement!.closest('[data-wood]');
const moves = ({ at, speed }: Spring) => Math.abs(at) + Math.abs(speed) > 0.002;

/**
 * Everything wooden that belongs to the screen: the bar at the top and the menu, a sign on two ropes. The page lays it
 * out and answers clicks; this gives every `[data-wood]` in it a body. It is a scene of its own, drawn over the forest,
 * so that its light does not depend on where the camera looks.
 */
export function Woodwork({ live }: { live: Live }) {
  const invalidate = useThree((s) => s.invalidate);
  const canvas = useThree((s) => s.gl.domElement);
  const [it] = useState(build);

  useEffect(() => {
    const page = canvas.closest<HTMLElement>('.page')!;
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
      if (isMenuOpen() || (e.target as Element).closest?.('[data-wood]')) stir();
    };
    const observer = new MutationObserver((changes) => {
      if (changes.some(({ target }) => !canvas.contains(target))) change();
    });
    observer.observe(page, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['aria-checked', 'aria-disabled', 'aria-pressed', 'aria-expanded', 'class', 'd', 'data-box', 'data-fit', 'data-state', 'data-wood', 'open'] });
    // Letters painted before the font has arrived are painted again.
    void document.fonts.ready.then(change);
    const events = ['pointerdown', 'pointerup', 'keydown', 'keyup', 'resize', 'pad'] as const;
    events.forEach((name) => window.addEventListener(name, stir));
    window.addEventListener('pointermove', onMove);
    page.addEventListener('scroll', stir, true);
    change();
    return () => {
      observer.disconnect();
      events.forEach((name) => window.removeEventListener(name, stir));
      window.removeEventListener('pointermove', onMove);
      page.removeEventListener('scroll', stir, true);
    };
  }, [canvas, it, live, invalidate]);

  const drop = (planks: Map<HTMLElement, Plank>, isGone: (piece: HTMLElement) => boolean = () => true) => {
    for (const [piece, plank] of planks) {
      if (!isGone(piece)) continue;
      discard(plank.hinge);
      delete piece.dataset.carved;
      planks.delete(piece);
      it.seen.delete(piece);
    }
  };
  const clearSign = () => {
    drop(it.signPlanks);
    for (const one of [...it.ropes.children]) discard(one as Group);
    it.fall = { at: 1.3, speed: 0 };
    (it.veil.material as MeshBasicMaterial).opacity = 0;
  };
  useEffect(
    () => () => {
      clearSign();
      drop(it.barPlanks);
    },
    [],
  );

  /** The plank of a piece, made again if the piece looks different now. */
  const plankOf = (planks: Map<HTMLElement, Plank>, parent: Group, piece: HTMLElement, i: number, isQuick = false): Plank => {
    const old = planks.get(piece);
    const seen = it.seen.get(piece);
    if (old && seen?.version === it.version && seen.look.startsWith(`${piece.offsetWidth} ${piece.offsetHeight} ${fitOf(piece)} `)) return old;
    // From now on the page hides its own ink.
    piece.dataset.carved = '';
    const look = lookOf(piece);
    it.seen.set(piece, { version: it.version, look });
    if (old?.look === look) return old;
    const made = carve(piece, i);
    if (old) {
      discard(old.group);
      old.hinge.add(made.group);
      // The acorn slides from where it was.
      if (old.toggle && made.toggle) made.toggle.at = old.toggle.at;
      const plank = Object.assign(old, made, { look });
      return plank;
    }
    const plank = {
      ...made, look, hinge: new Group().add(made.group), ropes: new Group(), ropeLength: 0,
      swing: { at: live.still ? 0 : isQuick ? -0.5 : -1.5, speed: 0 }, from: isQuick ? 0 : live.now + i * 0.035, lift: 0,
    };
    plank.hinge.add(plank.ropes);
    parent.add(plank.hinge);
    planks.set(piece, plank);
    return plank;
  };

  /** Comes forward under the pointer, gives way to a press, and slides its acorn. */
  const respond = (piece: HTMLElement, plank: Plank) => {
    const isButton = piece.matches('button, summary');
    const goal = !isButton ? 0 : piece.matches(':active') ? -0.05 : piece.matches(isPadUsed() ? ':focus' : ':hover, :focus-visible') ? 0.13 : 0;
    plank.lift = ease(plank.lift, goal, 16, live);
    plank.group.position.z = plank.lift;
    const { toggle } = plank;
    if (!toggle) return;
    toggle.at = ease(toggle.at, toggle.isOn ? 1 : -1, 14, live);
    toggle.knob.position.x = toggle.at * toggle.reach;
    toggle.knob.rotation.z = -toggle.at * 0.35;
  };

  const followSign = (menu: HTMLElement, frame: DOMRect) => {
    const pieces = [...menu.querySelectorAll<HTMLElement>('[data-wood]')].filter((piece) => piece.offsetWidth > 0);
    drop(it.signPlanks, (piece) => !pieces.includes(piece));
    // Once the sign hangs, turning a page must not make anybody wait.
    const isQuick = it.fall.at < 0.2;
    const hooks: { x: number; low: number }[] = [];
    pieces.forEach((piece, i) => {
      const box = piece.getBoundingClientRect();
      const plank = plankOf(it.signPlanks, it.sign, piece, i, isQuick);
      // It hangs from its upper edge.
      plank.hinge.position.set((box.left + box.width / 2 - frame.left - frame.width / 2) * PIXEL, (frame.top + frame.height / 2 - box.top) * PIXEL, isInside(piece) ? 0.05 : 0);
      plank.group.position.y = (-box.height * PIXEL) / 2;
      if (live.now >= plank.from) spring(plank.swing, SWING, live.delta);
      plank.hinge.rotation.x = live.still ? 0 : plank.swing.at;
      plank.hinge.visible = live.still || live.now >= plank.from;
      respond(piece, plank);
      if (isInside(piece)) return;
      const nail = NAIL * scale;
      for (const x of box.width < NARROW * scale ? [box.left + box.width / 2] : [box.left + nail, box.right - nail]) {
        const hook = hooks.find((one) => Math.abs(one.x - x) < nail / 2);
        if (hook) hook.low = Math.max(hook.low, box.bottom);
        else hooks.push({ x, low: box.bottom });
      }
    });
    // Planks below each other share their ropes. Each rope comes from above the window and ends below its last plank.
    const above = frame.height * 0.7;
    const longest = (frame.height + above + 16) * PIXEL;
    if (longest !== it.ropeLength) {
      it.ropeLength = longest;
      for (const one of [...it.ropes.children]) discard(one as Group);
    }
    while (it.ropes.children.length > hooks.length) discard(it.ropes.children.at(-1) as Group);
    while (it.ropes.children.length < hooks.length) it.ropes.add(rope(longest));
    hooks.forEach(({ x, low }, i) => {
      const length = (low - frame.top + above + 16) * PIXEL;
      it.ropes.children[i].position.set((x - frame.left - frame.width / 2) * PIXEL, (frame.height / 2 + above) * PIXEL + longest - length, -0.06);
    });
  };

  /** Each piece hangs from above the picture, or from the piece over it, and sways with it. */
  const followBar = (page: HTMLElement, frame: DOMRect) => {
    // On a phone on its side the picture of a meeting does not reach the bar, which then stays plain.
    const pieces = [...page.querySelectorAll<HTMLElement>('[data-wood]')].filter((piece) => {
      // The sheet of a meeting and the cards over the walk are paper, and so are the buttons on them.
      if (!piece.offsetWidth || piece.closest('dialog, .panel, .speech')) return false;
      const box = piece.getBoundingClientRect();
      return box.right <= frame.right + 1 && box.bottom > frame.top;
    });
    drop(it.barPlanks, (piece) => !pieces.includes(piece));
    const boxes = pieces.map((piece) => piece.getBoundingClientRect());
    pieces.forEach((piece, i) => {
      const box = boxes[i];
      const plank = plankOf(it.barPlanks, it.bar, piece, i + 40);
      const middle = box.left + box.width / 2;
      if (piece.dataset.stands !== undefined) {
        // This one stands on two posts at the lower edge, and ducks when the bar goes up.
        const length = Math.round(frame.bottom - box.top + ABOVE * scale) * PIXEL;
        if (length !== plank.ropeLength) {
          plank.ropeLength = length;
          for (const one of [...plank.ropes.children]) discard(one as Group);
          for (const side of [-1, 1]) {
            const one = post(length, side + 1);
            one.position.x = side * (box.width / 2 - NAIL * scale * 1.6) * PIXEL;
            plank.ropes.add(one);
          }
        }
        plank.hinge.position.set((middle - frame.left - frame.width / 2) * PIXEL, -(frame.height / 2) * PIXEL - 2 * it.rise.at, 0);
        plank.group.position.set(0, (frame.bottom - box.top - box.height / 2) * PIXEL, plank.group.position.z);
        plank.ropes.position.set(0, (frame.bottom - box.top - 6) * PIXEL, -0.12);
        spring(plank.swing, SWAY, live.delta);
        plank.hinge.rotation.x = live.still ? 0 : plank.swing.at * 0.25;
        return respond(piece, plank);
      }
      const over = boxes.findIndex((b) => b.bottom <= box.top + 1 && b.left < middle && b.right > middle);
      const holder = over < 0 ? box : boxes[over];
      const from = over < 0 ? frame.top - ABOVE * scale : boxes[over].bottom - 6;
      const length = Math.round(box.top - from + 8) * PIXEL;
      if (length !== plank.ropeLength) {
        plank.ropeLength = length;
        for (const one of [...plank.ropes.children]) discard(one as Group);
        const isSlice = piece.dataset.wood === 'slice';
        const sides = isSlice || box.width < NARROW * scale ? [0] : [-1, 1];
        for (const side of sides) {
          const one = rope(length, false);
          one.position.x = side * (box.width / 2 - NAIL * scale) * PIXEL;
          plank.ropes.add(one);
        }
      }
      // Everything turns around a point above the picture, so that a chain of planks stays a chain.
      const pivot = frame.top - ABOVE * scale;
      const center = holder.left + holder.width / 2;
      const x = (middle - center) * PIXEL;
      plank.hinge.position.set((center - frame.left - frame.width / 2) * PIXEL, (frame.height / 2 + ABOVE * scale) * PIXEL, 0);
      plank.group.position.set(x, -(box.top + box.height / 2 - pivot) * PIXEL, plank.group.position.z);
      plank.ropes.position.set(x, -(from - pivot) * PIXEL, -0.06);
      spring(plank.swing, SWAY, live.delta);
      plank.hinge.rotation.x = live.still ? 0 : plank.swing.at * 0.25;
      plank.hinge.rotation.z = live.still ? 0 : Math.sin(live.now * 1.1 + center * 0.013) * 0.012;
      respond(piece, plank);
    });
  };

  useFrame(({ gl }) => {
    const { page, element: menu } = useMenu.getState();
    const isOpen = page !== null && menu !== null;
    // Where the picture really is on the screen, also while it is changing its size.
    const frame = gl.domElement.getBoundingClientRect();
    if (!frame.width) return;
    if (measure()) {
      clearSign();
      drop(it.barPlanks);
    }
    const { camera, sign, fall, rise } = it;
    const height = frame.height * PIXEL;
    camera.aspect = frame.width / frame.height;
    camera.fov = 2 * MathUtils.radToDeg(Math.atan(height / 2 / DISTANCE));
    camera.updateProjectionMatrix();

    followBar(gl.domElement.closest<HTMLElement>('.page')!, frame);
    if (live.still) rise.at = isOpen ? RISE : 0;
    else if (isOpen) {
      rise.at = ease(rise.at, RISE, 7, live);
      rise.speed = 0;
    } else spring(rise, FALL, live.delta);
    it.bar.position.y = rise.at;
    it.bar.visible = !(isOpen && rise.at > RISE * 0.98);

    // In a meeting the picture is small again at once, and there is no room for the menu to say goodbye.
    if (!isOpen && (live.still || useGame.getState().screen !== 'map' || fall.at > 1.2)) {
      if (it.signPlanks.size > 0) clearSign();
    } else if (isOpen) {
      followSign(menu, frame);
      if (live.still) fall.at = 0;
      else spring(fall, FALL, live.delta);
    } else {
      fall.speed = Math.max(0, fall.speed) + 14 * live.delta;
      fall.at += fall.speed * live.delta;
      wake(live, 0.3);
    }
    const hasSign = it.signPlanks.size > 0;
    const all = [...it.signPlanks.values(), ...it.barPlanks.values()];
    if (!live.still && ((hasSign && moves(fall)) || (!isOpen && moves(rise)) || all.some(({ swing }) => moves(swing)))) wake(live, 0.3);
    sign.position.y = fall.at * height;
    // It turns a little towards the pointer.
    const breeze = live.still ? 0 : Math.sin(live.now * 0.9) * 0.008;
    sign.rotation.y = ease(sign.rotation.y, live.still ? 0 : it.pointer.x * 0.05 + breeze, 5, live);
    sign.rotation.x = ease(sign.rotation.x, live.still ? 0 : it.pointer.y * 0.03, 5, live);
    const veil = it.veil.material as MeshBasicMaterial;
    veil.opacity = ease(veil.opacity, isOpen ? 0.5 : 0, 9, live);
    it.veil.visible = veil.opacity > 0.004;

    it.sun.color.copy(light.sun);
    it.sun.intensity = 2.3;
    it.sky.color.copy(light.shade);
    it.sky.groundColor.copy(light.bounce);
    it.sky.intensity = 1.9;
    // The shadows reach as far as the picture.
    const reach = Math.max(2, (Math.max(frame.width, frame.height) / 2) * PIXEL + 0.5);
    const shadow = it.sun.shadow.camera;
    if (shadow.right !== reach) {
      Object.assign(shadow, { left: -reach, right: reach, top: reach, bottom: -reach });
      shadow.updateProjectionMatrix();
    }

    const { autoClear } = gl;
    gl.autoClear = false;
    gl.clearDepth();
    gl.render(it.scene, camera);
    gl.autoClear = autoClear;
  }, 2);
  return null;
}

/** Draws the forest when `Glow` does not: with `Woodwork` mounted, React Three Fiber leaves the drawing to us. */
export function Plain() {
  useFrame(({ gl, scene, camera }) => gl.render(scene, camera), 1);
  return null;
}
