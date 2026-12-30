import { Vector3 } from 'three';
import { syllableAt } from './body';
import { planBeats, type Seat } from './director';
import forest from './forest.json';
import { heightAt, type Point } from './walk';

/** What the scene shares between components from frame to frame, outside React. */
export type Live = {
  /** Seconds. */
  now: number;
  /** Seconds since the last frame, never more than a tenth. */
  delta: number;
  /** Draw at full rate until then; after that the forest only breathes. */
  awakeUntil: number;
  beats: ReturnType<typeof planBeats>;
  talking: Seat | 'you' | null;
  /** The voice being heard: whose it is and how far it opens the mouth. Null when only the text tells who talks. */
  sound: { id: string | null; open: number } | null;
  /** The visitor prefers no movement: poses change at once. */
  still: boolean;
  heads: Record<Seat, Vector3>;
  /** Where you are in a meeting: the camera. */
  eye: Vector3;
  /** The rabbit. `heading` 0 looks south, towards +z. */
  you: { at: Vector3; heading: number; speed: number; head: Vector3 };
  /** Where the one you are talking to stands. */
  partner: Point | null;
  /** Who walks beside you. */
  company: Point | null;
  /** You crouch behind a bush, and `partner` is the middle of those you listen to. */
  hides: boolean;
  /** Points still to walk through after a tap. */
  path: Point[];
  /** The camera on its walk behind the rabbit. */
  view: { yaw: number; pitch: number; zoom: number; touchedAt: number };
  /** How far the camera is from the whole table (1) to your chair (0). */
  wide: number;
};

const [x, z] = forest.spawn;

export const newLive = (): Live => ({
  now: 0,
  delta: 0,
  awakeUntil: 0,
  beats: [],
  talking: null,
  sound: null,
  still: false,
  heads: { left: new Vector3(), middle: new Vector3(), right: new Vector3() },
  eye: new Vector3(),
  you: { at: new Vector3(x, heightAt(x, z), z), heading: -0.72, speed: 0, head: new Vector3(x, 1, z) },
  partner: null,
  company: null,
  hides: false,
  path: [],
  view: { yaw: 1.2, pitch: 0.28, zoom: 1, touchedAt: -10 },
  wide: 1,
});

export const seconds = () => performance.now() / 1000;

export function wake(live: Live, spell = 2) {
  live.awakeUntil = Math.max(live.awakeUntil, live.now + spell);
}

/** Moves towards a goal at a rate that does not depend on the frame rate. */
export const ease = (value: number, goal: number, rate: number, live: Live) =>
  live.still ? goal : goal + (value - goal) * Math.exp(-rate * live.delta);

/** How far a talking mouth is open, from 0 to 1: from the real sound, or made up. */
export const mouthNow = (live: Live, t: number) => (live.sound ? live.sound.open : syllableAt(t));

export type Glide = { at: number; speed: number };
export const glide = (at = 0): Glide => ({ at, speed: 0 });

/** Like `ease`, but also starts gently: a goal that jumps never makes the value jerk. `time` is roughly how long it takes. */
export function glideTo(g: Glide, goal: number, time: number, live: Pick<Live, 'still' | 'delta'>) {
  if (live.still) {
    g.speed = 0;
    return (g.at = goal);
  }
  const rate = 2 / time;
  const off = g.at - goal;
  const pull = (g.speed + rate * off) * live.delta;
  const left = Math.exp(-rate * live.delta);
  g.speed = (g.speed - rate * pull) * left;
  return (g.at = goal + (off + pull) * left);
}

/** The short way round from one angle to another. */
export const turnTo = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
