/** Tap and drag, resolved in screen space so that small toys stay easy to grab on a phone. */
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Box3, Vector3 } from 'three';
import { ANCHOR_POSITION, SIZE } from '../lesson/layout';
import { ANCHORS, MOVABLES, type Movable, type Noun } from '../lesson/words';
import { isTaskDone, useLesson } from '../stores/lesson';
import { nearestSpot, pixelsPerMetre, rayThrough, toScreen } from './framing';
import { live } from './live';

type Press = {
  id: number;
  x: number;
  y: number;
  noun: Noun | null;
  grab: Movable | null;
  /** From the pointer to the centre of the grabbed object, so that it does not jump into the hand. */
  dx: number;
  dy: number;
  moved: boolean;
};

const HITBOX = ANCHORS.map((noun) => {
  const [x, y, z] = ANCHOR_POSITION[noun];
  const [w, h, d] = SIZE[noun];
  return { noun, box: new Box3(new Vector3(x - w / 2, y, z - d / 2), new Vector3(x + w / 2, y + h, z + d / 2)) };
});
/** A fingertip hides what it touches: hold the toy this many px above it. */
const FINGER = 30;

/** Whether dragging moves things for good. Otherwise a toy can be tugged, but springs back. */
const canMove = () => {
  const s = useLesson.getState();
  return s.phase !== 'meet' && s.phase !== 'say' && !isTaskDone(s);
};

export function usePointer() {
  const canvas = useThree((s) => s.gl.domElement);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    let press: Press | null = null;
    const point = new Vector3();

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const centreOf = (m: Movable) => {
      const { camera, size } = get();
      point.copy(live.position[m]).y += SIZE[m][1] / 2;
      return toScreen(point, camera, size);
    };

    /** Closest movable whose outline, widened by `slack` px (at least `min` px in all), contains the point. */
    const movableAt = (x: number, y: number, slack: number, min: number) => {
      const { camera, size } = get();
      let best: Movable | null = null;
      let bestDistance = Infinity;
      for (const m of MOVABLES) {
        const p = centreOf(m);
        const radius = Math.max(min, (Math.max(...SIZE[m]) / 2) * pixelsPerMetre(point, camera, size) + slack);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < radius && d < bestDistance) [best, bestDistance] = [m, d];
      }
      return best;
    };
    const furnitureAt = (x: number, y: number): Noun | null => {
      const { camera, size } = get();
      const ray = rayThrough(x, y, camera, size);
      let best: Noun | null = null;
      let bestDistance = Infinity;
      for (const { noun, box } of HITBOX) {
        if (!ray.intersectBox(box, point)) continue;
        const d = point.distanceTo(ray.origin);
        if (d < bestDistance) [best, bestDistance] = [noun, d];
      }
      return best;
    };
    const nounAt = (x: number, y: number) => movableAt(x, y, 4, 0) ?? furnitureAt(x, y) ?? movableAt(x, y, 14, 30);

    const spotAt = (m: Movable, x: number, y: number) => {
      const { camera, size } = get();
      return nearestSpot(m, x, y, camera, size, useLesson.getState().hover);
    };
    /** The toy follows the pointer exactly; the place is judged by where the toy is seen, not the finger. */
    const follow = (p: Press, x: number, y: number, touch: boolean) => {
      live.pointer.x = x + p.dx;
      live.pointer.y = y + p.dy;
      live.pointer.lift = touch ? FINGER : 0;
    };
    const spotUnderToy = (m: Movable) => spotAt(m, live.pointer.x, live.pointer.y - live.pointer.lift);

    const stopDragging = () => {
      live.dragging = null;
      canvas.style.cursor = '';
      invalidate();
    };

    const down = (e: PointerEvent) => {
      if (press || e.button !== 0) return; // a second finger never interferes
      const { x, y } = local(e);
      const grab = movableAt(x, y, 12, 32);
      const centre = grab && centreOf(grab);
      const dx = centre ? centre.x - x : 0;
      const dy = centre ? centre.y - y : 0;
      press = { id: e.pointerId, x, y, noun: nounAt(x, y), grab, dx, dy, moved: false };
      canvas.setPointerCapture(e.pointerId);
    };

    const move = (e: PointerEvent) => {
      const { x, y } = local(e);
      if (!press) {
        if (e.pointerType === 'mouse' && e.target === canvas) {
          canvas.style.cursor = movableAt(x, y, 12, 32) ? 'grab' : nounAt(x, y) ? 'pointer' : '';
        }
        return;
      }
      if (e.pointerId !== press.id) return;
      const touch = e.pointerType !== 'mouse';
      if (!press.moved && Math.hypot(x - press.x, y - press.y) > (touch ? 9 : 5)) {
        press.moved = true;
        if (press.grab) {
          if (canMove()) useLesson.getState().pick(press.grab);
          else useLesson.getState().drop(null);
          live.tug = !canMove();
          live.dragging = press.grab;
          canvas.style.cursor = 'grabbing';
        }
      }
      if (!live.dragging) return;
      if (!live.tug && useLesson.getState().held !== live.dragging) return stopDragging(); // the lesson moved on
      follow(press, x, y, touch);
      if (!live.tug) useLesson.getState().setHover(spotUnderToy(live.dragging));
      invalidate();
    };

    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      const from = press;
      const { noun, moved, x: x0, y: y0 } = from;
      press = null;
      const { x, y } = local(e);
      const s = useLesson.getState();
      if (live.dragging) {
        const toy = live.dragging;
        const mine = s.held === toy;
        follow(from, x, y, e.pointerType !== 'mouse');
        const spot = spotUnderToy(toy);
        stopDragging();
        if (mine) s.drop(spot);
        else if (live.tug) s.tap(toy);
        return;
      }
      if (moved && Math.hypot(x - x0, y - y0) > 40) return; // a swipe; anything shorter is a clumsy tap
      const spot = s.held ? spotAt(s.held, x, y) : null;
      if (spot) s.drop(spot);
      else if (noun) s.tap(noun);
    };

    const cancel = () => {
      press = null;
      if (!live.dragging) return;
      const mine = useLesson.getState().held === live.dragging;
      stopDragging();
      if (mine) useLesson.getState().drop(null);
    };
    const cancelPointer = (e: PointerEvent) => {
      if (press?.id === e.pointerId) cancel();
    };
    const noMenu = (e: Event) => e.preventDefault(); // a long press is a slow drag

    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('contextmenu', noMenu);
    canvas.addEventListener('lostpointercapture', cancelPointer);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancelPointer);
    window.addEventListener('blur', cancel);
    return () => {
      cancel();
      canvas.removeEventListener('pointerdown', down);
      canvas.removeEventListener('contextmenu', noMenu);
      canvas.removeEventListener('lostpointercapture', cancelPointer);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancelPointer);
      window.removeEventListener('blur', cancel);
    };
  }, [canvas, get, invalidate]);
}
