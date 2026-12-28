import { Vector3 } from 'three';
import { planBeats, type Seat } from './director';

/** What the scene shares between components from frame to frame, outside React. */
export type Live = {
  /** Seconds. */
  now: number;
  /** Draw at full rate until then; after that people only breathe and blink. */
  awakeUntil: number;
  /** Set by anyone whose eyes were moving in the last frame. */
  blinking: boolean;
  beats: ReturnType<typeof planBeats>;
  talking: Seat | 'you' | null;
  /** The visitor prefers no movement: poses change at once. */
  still: boolean;
  heads: Record<Seat, Vector3>;
  /** Where you are: the camera. */
  eye: Vector3;
};

export const newLive = (): Live => ({
  now: 0,
  awakeUntil: 0,
  blinking: false,
  beats: [],
  talking: null,
  still: false,
  heads: { left: new Vector3(-0.63, 1.2, -0.92), middle: new Vector3(0, 1.2, -1), right: new Vector3(0.63, 1.2, -0.92) },
  eye: new Vector3(0, 1.4, 1.6),
});

export const seconds = () => performance.now() / 1000;

export function wake(live: Live, spell = 2) {
  live.awakeUntil = Math.max(live.awakeUntil, live.now + spell);
}
