/** Per-frame state shared by the pointer code and the meshes. Mutated outside React on purpose. */
import { Vector3 } from 'three';
import { placePosition } from '../lesson/layout';
import type { Anchor, Movable, Noun } from '../lesson/words';

const at = (m: Movable) => new Vector3(...placePosition(m, null));

export const live = {
  /** Where each movable is drawn right now. */
  position: { cat: at('cat'), ball: at('ball'), cup: at('cup') } as Record<Movable, Vector3>,
  /** Object under the pointer; the store's `held` may also come from the keyboard. */
  dragging: null as Movable | null,
  dragPoint: new Vector3(),
  /** Seconds since the last tap of each noun; Infinity when at rest. */
  sinceTap: {} as Partial<Record<Noun, number>>,
  /** Current hop of the furniture, so that whatever stands on it goes along. */
  furniture: {
    box: { lift: 0, stretch: 1 },
    table: { lift: 0, stretch: 1 },
    chair: { lift: 0, stretch: 1 },
  } as Record<Anchor, { lift: number; stretch: number }>,
  /** Where the right answer just landed; consumed by the ripple. */
  landed: null as Vector3 | null,
};

const query = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
export const reducedMotion = () => query?.matches ?? false;
