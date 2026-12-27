/** Tap and drag, resolved in screen space so that small toys stay easy to grab on a phone. */
import { useThree } from '@react-three/fiber';
import { useEffect } from 'react';
import { Box3, Plane, Raycaster, Vector2, Vector3 } from 'three';
import { ANCHOR_POSITION, SIZE } from '../lesson/layout';
import { ANCHORS, MOVABLES, type Movable, type Noun } from '../lesson/words';
import { isTaskDone, useLesson } from '../stores/lesson';
import { nearestSpot, pixelsPerMetre, toScreen } from './framing';
import { live } from './live';

type Press = {
  id: number;
  x: number;
  y: number;
  noun: Noun | null;
  grab: Movable | null;
  moved: boolean;
};

const HITBOX = ANCHORS.map((noun) => {
  const [x, y, z] = ANCHOR_POSITION[noun];
  const [w, h, d] = SIZE[noun];
  return { noun, box: new Box3(new Vector3(x - w / 2, y, z - d / 2), new Vector3(x + w / 2, y + h, z + d / 2)) };
});
const FLOOR = new Plane(new Vector3(0, 1, 0), 0);
/** A held object travels on a plane facing the camera, in front of all furniture. */
const FRONT = new Vector3(0, 0.3, 1.32);

const canDrag = () => {
  const s = useLesson.getState();
  return s.phase !== 'meet' && s.phase !== 'say' && !isTaskDone(s);
};

export function usePointer() {
  const canvas = useThree((s) => s.gl.domElement);
  const get = useThree((s) => s.get);
  const invalidate = useThree((s) => s.invalidate);

  useEffect(() => {
    let press: Press | null = null;
    const raycaster = new Raycaster();
    const ndc = new Vector2();
    const point = new Vector3();
    const front = new Plane();

    const local = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const aim = (x: number, y: number) => {
      const { camera, size } = get();
      raycaster.setFromCamera(ndc.set((x / size.width) * 2 - 1, 1 - (y / size.height) * 2), camera);
      return raycaster.ray;
    };

    /** Closest movable whose outline, widened by `slack` px (at least `min` px in all), contains the point. */
    const movableAt = (x: number, y: number, slack: number, min: number) => {
      const { camera, size } = get();
      let best: Movable | null = null;
      let bestDistance = Infinity;
      for (const m of MOVABLES) {
        point.copy(live.position[m]).y += SIZE[m][1] / 2;
        const p = toScreen(point, camera, size);
        const radius = Math.max(min, (Math.max(...SIZE[m]) / 2) * pixelsPerMetre(point, camera, size) + slack);
        const d = Math.hypot(p.x - x, p.y - y);
        if (d < radius && d < bestDistance) [best, bestDistance] = [m, d];
      }
      return best;
    };
    const furnitureAt = (x: number, y: number): Noun | null => {
      const ray = aim(x, y);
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

    const follow = (x: number, y: number, touch: boolean) => {
      const { camera } = get();
      // Keep the toy visible above a fingertip; centre it on a mouse pointer.
      const ray = aim(x, touch ? y - 26 : y);
      front.setFromNormalAndCoplanarPoint(camera.getWorldDirection(point), FRONT);
      if (!ray.intersectPlane(front, live.dragPoint)) return;
      live.dragPoint.y -= 0.12;
      if (live.dragPoint.y < 0) ray.intersectPlane(FLOOR, live.dragPoint);
    };

    const spotAt = (x: number, y: number) => {
      const { camera, size } = get();
      return nearestSpot(x, y, camera, size, useLesson.getState().hover);
    };

    const stopDragging = () => {
      live.dragging = null;
      canvas.style.cursor = '';
      invalidate();
    };

    const down = (e: PointerEvent) => {
      if (press || e.button !== 0) return; // a second finger never interferes
      const { x, y } = local(e);
      press = { id: e.pointerId, x, y, noun: nounAt(x, y), grab: movableAt(x, y, 12, 32), moved: false };
      canvas.setPointerCapture(e.pointerId);
    };

    const move = (e: PointerEvent) => {
      const { x, y } = local(e);
      if (!press) {
        if (e.pointerType === 'mouse' && e.target === canvas) {
          canvas.style.cursor = canDrag() && movableAt(x, y, 12, 32) ? 'grab' : nounAt(x, y) ? 'pointer' : '';
        }
        return;
      }
      if (e.pointerId !== press.id) return;
      const touch = e.pointerType !== 'mouse';
      if (!press.moved && Math.hypot(x - press.x, y - press.y) > (touch ? 9 : 5)) {
        press.moved = true;
        if (press.grab && canDrag()) {
          follow(x, y, touch);
          useLesson.getState().pick(press.grab);
          live.dragging = press.grab;
          canvas.style.cursor = 'grabbing';
        }
      }
      if (!live.dragging) return;
      if (useLesson.getState().held !== live.dragging) return stopDragging(); // the lesson moved on
      follow(x, y, touch);
      useLesson.getState().setHover(spotAt(x, y));
      invalidate();
    };

    const up = (e: PointerEvent) => {
      if (!press || e.pointerId !== press.id) return;
      const { noun, moved, x: x0, y: y0 } = press;
      press = null;
      const { x, y } = local(e);
      const s = useLesson.getState();
      if (live.dragging) {
        const mine = s.held === live.dragging;
        const spot = spotAt(x, y);
        stopDragging();
        if (mine) s.drop(spot);
        return;
      }
      // Where dragging is off, a clumsy tap is still a tap.
      if (moved && (canDrag() || Math.hypot(x - x0, y - y0) > 40)) return;
      const spot = s.held ? spotAt(x, y) : null;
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
