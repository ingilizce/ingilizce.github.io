/** How a neighbour walks beside you, waits for you and goes home again. Plain numbers, no three.js and no stores: chance and time come from outside. */
import forest from './forest.json';
import { gaitAt } from './gait';
import { bodies, canStep, findPath, heightAt, isClear, move, type Body, type Point } from './walk';

const { atan2, cos, exp, hypot, max, min, sin } = Math;
const clamp = (v: number, low: number, high: number) => min(high, max(low, v));
const turnTo = (from: number, to: number) => atan2(sin(to - from), cos(to - from));
const between = (a: Point, b: Point) => hypot(b.x - a.x, b.z - a.z);

/** Metres a second: while you walk and talk, and while you think about your reply. */
export const STROLL_PACE = 1.25;
export const THINK_PACE = 0.55;
/** This far away from their way, or from you, they stop and wait. */
const STRAY = 4;
/** This far apart, nobody walks together any more; after the goodbye it is much less. */
export const LOST = 7;
export const PARTED = 2.6;
/** Metres beside you, by how close they feel: from -2 to 2. */
const APART = [1.6, 1.3, 1, 0.84, 0.72];
export const apartFor = (closeness: number) => APART[closeness + 2];
/** Room a walking neighbour leaves you, and the room you leave them: the radius of a body, like that of a tree. */
const ROOM = { you: 0.32, walking: 0.22, home: 0.35 };

export type Walker = Point & {
  y: number;
  /** Which way they look, like yours: 0 is south. While they are at home, Neighbour.tsx decides it. */
  heading: number;
  speed: number;
  /** Steps taken, in cycles of both feet, as in Player.tsx. */
  step: number;
  mode: 'home' | 'hop' | 'with' | 'back';
  home: Point;
  /** Size of the model: small legs take small steps. */
  scale: number;
  /** For the one who lives on the water: where the shore is one jump away. */
  shores: Point[];
  hop: { from: Point & { y: number }; to: Point & { y: number }; t: number; then: 'with' | 'home' } | null;
  /** They are on the move, not just shifting their feet. */
  goes: boolean;
  /** 1 on your left, -1 on your right. */
  side: 1 | -1;
  path: Point[];
  /** Seconds until they may look for a new way. */
  patience: number;
  body: Body;
};
export type You = Point & { heading: number; speed: number };

const SHORES: Partial<Record<string, Point[]>> = { frog: [{ x: 2.9, z: 7.2 }, { x: -0.9, z: 6.9 }] };

export function newWalker(animal: string, scale = 1): Walker {
  const [x, z] = forest.folk[animal as keyof typeof forest.folk];
  const shores = SHORES[animal] ?? [];
  return {
    x, z, y: shores.length ? 0 : heightAt(x, z), heading: 0, speed: 0, step: 0, mode: 'home', home: { x, z }, scale, shores, hop: null,
    goes: false, side: 1, path: [], patience: 0, body: bodies[animal],
  };
}

/** Everybody who lives here. The scene moves them, and draws them where they are. */
export const walkers: Record<string, Walker> = Object.fromEntries(Object.keys(forest.folk).map((animal) => [animal, newWalker(animal)]));

/** A way as a line: how long it is, and any point on it by metres from its start. */
export type Way = { points: Point[]; at: number[]; length: number };
export function wayOf(route: [number, number][]): Way {
  const points = route.map(([x, z]) => ({ x, z }));
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1] + between(points[i - 1], points[i]));
  return { points, at, length: at.at(-1)! };
}
export function pointOn({ points, at }: Way, s: number): Point {
  const i = clamp(at.findIndex((far) => far >= s), 1, points.length - 1);
  const t = s <= 0 ? 0 : at.at(-1)! <= s ? 1 : (s - at[i - 1]) / (at[i] - at[i - 1]);
  const [a, b] = s >= at.at(-1)! ? points.slice(-2) : [points[i - 1], points[i]];
  return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
}
/** Which way the way goes there, smoothed over its corners. */
const headingOn = (way: Way, s: number) => {
  const [a, b] = [pointOn(way, max(0, min(way.length - 1.2, s - 0.4))), pointOn(way, min(way.length, max(1.2, s + 0.8)))];
  return atan2(b.x - a.x, b.z - a.z);
};
/** How far along the way you are, and how far beside it. */
export function progressOn(way: Way, you: Point): { s: number; off: number } {
  let best = { s: 0, off: Infinity };
  for (let i = 1; i < way.points.length; i++) {
    const [a, b] = [way.points[i - 1], way.points[i]];
    const long = way.at[i] - way.at[i - 1];
    const t = clamp(((you.x - a.x) * (b.x - a.x) + (you.z - a.z) * (b.z - a.z)) / long ** 2, 0, 1);
    const off = hypot(a.x + (b.x - a.x) * t - you.x, a.z + (b.z - a.z) * t - you.z);
    if (off < best.off) best = { s: way.at[i - 1] + long * t, off };
  }
  return best;
}
/** Points for you to walk through, from where you are to `to` metres along the way. */
export function pathAlong(way: Way, you: Point, to: number): Point[] {
  const { s } = progressOn(way, you);
  if (to <= s + 0.2) return [];
  const ahead = way.points.filter((_, i) => way.at[i] > s + 0.3 && way.at[i] < to - 0.1);
  const points = [...ahead, pointOn(way, to)];
  return isClear(you, points[0]) ? points : [...findPath(you, points[0]), ...points.slice(1)];
}

/** What counts as solid for a neighbour also includes you. */
function besides<T>(you: Point, act: () => T): T {
  bodies.you = { x: you.x, z: you.z, r: ROOM.you };
  try {
    return act();
  } finally {
    delete bodies.you;
  }
}

/** They only ever move the way they look, one step after the other, so their feet do not slide. */
function walk(me: Walker, you: Point, direction: number, pace: number, delta: number) {
  const off = turnTo(me.heading, direction);
  // With their back to it they turn first.
  const wanted = pace * clamp(1.25 - Math.abs(off) * 0.8, 0.12, 1);
  me.speed = wanted + (me.speed - wanted) * exp(-7 * delta);
  me.heading += off * (1 - exp(-6 * delta));
  const came = besides(you, () => move(me, sin(me.heading) * me.speed * delta, cos(me.heading) * me.speed * delta, me.body));
  me.step = (me.step + came / (gaitAt(me.speed / me.scale).stride * me.scale)) % 1;
  return came;
}

function stand(me: Walker, face: number, delta: number) {
  me.speed *= exp(-11 * delta);
  if (me.speed < 0.02) me.speed = 0;
  me.heading += turnTo(me.heading, face) * (1 - exp(-3.5 * delta));
}

const settle = (me: Walker, delta: number) => {
  const ground = heightAt(me.x, me.z);
  me.y = ground + (me.y - ground) * exp(-18 * delta);
  me.body.x = me.x;
  me.body.z = me.z;
};

/** Where they would like to be: on their side of you, or as near to that as trees and water allow. */
function placeBeside(me: Walker, you: You, along: number, apart: number): Point | null {
  const here = { x: you.x, z: you.z };
  const [dx, dz] = [sin(along), cos(along)];
  const fits = (x: number, z: number) => canStep({ x, z }, x, z, me.body) && isClear(here, { x, z }, me.body);
  // Your left is at (cos, -sin) of the way you go.
  for (const far of [apart, apart * 0.8, APART[4]]) {
    const [x, z] = [you.x + dz * me.side * far, you.z - dx * me.side * far];
    if (fits(x, z)) return { x, z };
  }
  // Too narrow for two: behind you.
  const [x, z] = [you.x - dx * 0.85, you.z - dz * 0.85];
  return fits(x, z) ? { x, z } : null;
}

/** Sets out from home. Whoever sits in a boat jumps to the shore first, near you but not onto you. */
export function setOut(me: Walker, you: Point, side: 'left' | 'right') {
  me.side = side === 'left' ? 1 : -1;
  me.goes = false;
  me.path = [];
  me.patience = 0;
  me.body.r = ROOM.walking;
  if (me.mode === 'home' && me.shores.length) {
    const free = me.shores.filter((shore) => between(shore, you) > 0.75);
    jump(me, nearest(free, you), 'with');
  } else if (me.mode !== 'hop') me.mode = 'with';
}
const nearest = (all: Point[], to: Point) => all.toSorted((a, b) => between(a, to) - between(b, to))[0];

function jump(me: Walker, to: Point, then: 'with' | 'home') {
  me.mode = 'hop';
  me.hop = { from: { x: me.x, y: me.y, z: me.z }, to: { ...to, y: then === 'home' ? 0 : heightAt(to.x, to.z) }, t: 0, then };
}
const HOP = { seconds: 0.8, high: 0.9 };
/** Through the air. True when they have landed. */
export function hop(me: Walker, delta: number): boolean {
  const { from, to, then } = me.hop!;
  const t = (me.hop!.t = min(1, me.hop!.t + delta / HOP.seconds));
  me.speed = 0;
  me.x = from.x + (to.x - from.x) * t;
  me.z = from.z + (to.z - from.z) * t;
  me.y = from.y + (to.y - from.y) * t + HOP.high * 4 * t * (1 - t);
  me.heading += turnTo(me.heading, atan2(to.x - from.x, to.z - from.z)) * (1 - exp(-10 * delta));
  me.body.x = me.x;
  me.body.z = me.z;
  if (t < 1) return false;
  me.hop = null;
  if (then === 'home') goHome(me);
  else me.mode = 'with';
  return true;
}

/** One frame beside you: `apart` metres away, looking at you when you both stand, as far as they want to. False while they wait because you went elsewhere. */
export function follow(me: Walker, you: You, way: Way, apart: number, delta: number): boolean {
  const { s, off } = progressOn(way, you);
  const along = headingOn(way, s);
  const far = between(me, you);
  const toYou = atan2(you.x - me.x, you.z - me.z);
  const isWith = off < STRAY && far < STRAY + 1;
  const goal = isWith ? placeBeside(me, you, along, apart) : null;
  me.patience = max(0, me.patience - delta);
  const left = goal ? between(me, goal) : 0;
  const crowded = far < ROOM.you + 0.2 + 0.08;
  if (!goal || (you.speed < 0.15 && left < (me.goes ? 0.14 : 0.4) && !crowded)) me.goes = false;
  else if (left > 0.4 || you.speed > 0.25 || crowded) me.goes = true;
  if (!me.goes || !goal) {
    // Friends turn to each other when they stop. The others look where the way goes on.
    const share = goal ? clamp(1.5 - apart, 0.1, 0.75) : 1;
    stand(me, along + turnTo(along, toYou) * share, delta);
  } else {
    let aim = goal;
    if (besides(you, () => isClear(me, goal, me.body))) me.path = [];
    else if (left > 0.6) {
      if (me.patience === 0) {
        me.path = besides(you, () => findPath(me, goal, me.body));
        me.patience = 1.5;
      }
      while (me.path.length > 1 && between(me, me.path[0]) < 0.3) me.path.shift();
      aim = me.path[0] ?? goal;
    }
    const [dx, dz] = [sin(you.heading), cos(you.heading)];
    // A little ahead of the place beside you, or they would only turn towards you all the time.
    const lead = aim === goal ? you.speed * 0.55 : 0;
    const direction = atan2(aim.x + dx * lead - me.x, aim.z + dz * lead - me.z);
    const behind = (goal.x - me.x) * dx + (goal.z - me.z) * dz;
    const pace = you.speed > 0.15 && lead ? you.speed + behind * 1.6 : 0.2 + left * 1.5;
    walk(me, you, direction, clamp(pace, 0, max(1.6, you.speed * 1.3)), delta);
  }
  settle(me, delta);
  return isWith;
}

/** At home at once: only while nobody looks. */
export function goHome(me: Walker) {
  Object.assign(me, me.home, { y: me.shores.length ? 0 : heightAt(me.home.x, me.home.z), speed: 0, mode: 'home', path: [], hop: null });
  Object.assign(me.body, me.home, { r: ROOM.home });
}

const HOME_PACE = 1.2;
/** One frame of the way home. They walk around you, or wait until you make room. */
export function goBack(me: Walker, you: Point, delta: number) {
  if (me.mode !== 'back') {
    me.mode = 'back';
    me.path = [];
    me.patience = 0;
  }
  const goal = me.shores.length ? nearest(me.shores, me) : me.home;
  me.patience = max(0, me.patience - delta);
  const left = between(me, goal);
  if (left < 0.15) {
    if (me.shores.length) jump(me, me.home, 'home');
    else {
      // Where they stand now is near enough.
      me.speed = 0;
      me.mode = 'home';
      me.body.r = ROOM.home;
    }
    return;
  }
  if (!me.path.length && me.patience === 0) {
    me.path = besides(you, () => findPath(me, goal, me.body));
    // The last few steps lead exactly there, unless you stand there. Then they come as near as they can and look again later.
    const isOpen = me.path.length > 0 && between(me.path.at(-1)!, goal) < 0.6;
    if (isOpen) me.path.push(goal);
    me.patience = isOpen ? 1 : 3;
  }
  while (me.path.length > 1 && between(me, me.path[0]) < 0.2) me.path.shift();
  const aim = me.path[0];
  if (!aim) stand(me, atan2(you.x - me.x, you.z - me.z), delta);
  else {
    const pace = min(HOME_PACE, 0.25 + left * 2);
    const came = walk(me, you, atan2(aim.x - me.x, aim.z - me.z), pace, delta);
    if (came < me.speed * delta * 0.2 && me.patience === 0) me.path = [];
    if (me.path.length === 1 && me.path[0] !== goal && between(me, aim) < 0.2) me.path = [];
  }
  settle(me, delta);
}
