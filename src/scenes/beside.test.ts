import { afterEach, describe, expect, it } from 'vitest';
import { strolls } from '../game/stroll';
import { folk } from '../game/content';
import { STROLL_PACE, THINK_PACE, apartFor, follow, goBack, hop, newWalker, pathAlong, pointOn, progressOn, setOut, wayOf, type Walker, type You } from './beside';
import forest from './forest.json';
import { gaitAt } from './gait';
import { bodies, canStep, heightAt, isClear, move, type Point } from './walk';

const FRAME = 1 / 60;
const far = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const homes = structuredClone(bodies);
afterEach(() => {
  for (const animal in homes) Object.assign(bodies[animal], homes[animal]);
});
const animalOf = (who: string) => folk.find(({ id }) => id === who)!.animal;

const newYou = (x: number, z: number): You & { path: Point[] } => ({ x, z, heading: 0, speed: 0, path: [] });
type Rabbit = ReturnType<typeof newYou>;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
/** Walks as in Player.tsx. */
function steer(you: Rabbit, pace: number, direction: number | null = null) {
  while (you.path.length && far(you, you.path[0]) < 0.22) you.path.shift();
  const goal = direction ?? (you.path.length ? Math.atan2(you.path[0].x - you.x, you.path[0].z - you.z) : null);
  const wanted = goal === null ? 0 : pace;
  you.speed = wanted + (you.speed - wanted) * Math.exp(-(wanted ? 7 : 11) * FRAME);
  if (you.speed < 0.02) you.speed = 0;
  if (goal !== null) you.heading += turn(you.heading, goal) * (1 - Math.exp(-9 * FRAME));
  move(you, Math.sin(you.heading) * you.speed * FRAME, Math.cos(you.heading) * you.speed * FRAME);
}

const SOLID = forest.blocks.filter(([x, z]) => !Object.values(forest.folk).some(([a, b]) => a === x && b === z));
/** Watches every frame: nothing solid, no water, not through you, and no sliding feet. */
function watch(me: Walker, scale: number) {
  const seen = { nearest: Infinity, lowest: Infinity, room: Infinity, slid: 0, way: 0, steps: 0, leap: 0 };
  return {
    seen,
    frame(you: Point, act: () => void) {
      const before = { x: me.x, z: me.z, step: me.step, mode: me.mode };
      act();
      if (me.mode === 'hop' || before.mode === 'hop' || me.mode === 'home') return;
      const [dx, dz] = [me.x - before.x, me.z - before.z];
      const came = Math.hypot(dx, dz);
      seen.way += came;
      seen.lowest = Math.min(seen.lowest, heightAt(me.x, me.z));
      for (const [x, z, r] of SOLID) seen.room = Math.min(seen.room, Math.hypot(me.x - x, me.z - z) - r);
      seen.nearest = Math.min(seen.nearest, far(me, you));
      // What the feet do must be what the body does.
      const forward = dx * Math.sin(me.heading) + dz * Math.cos(me.heading);
      seen.slid += came - Math.max(0, forward);
      const steps = (me.step - before.step + 1) % 1;
      seen.steps = Math.max(seen.steps, Math.abs(steps * gaitAt(me.speed / scale).stride * scale - came));
      seen.leap = Math.max(seen.leap, came);
    },
    check() {
      expect(seen.lowest).toBeGreaterThan(0.07);
      expect(seen.room).toBeGreaterThan(0.19);
      expect(seen.steps).toBeLessThan(1e-5);
      expect(seen.leap).toBeLessThan(3.3 * FRAME);
    },
  };
}

describe.each(strolls)('the walk $id', (stroll) => {
  const way = wayOf(stroll.route);
  const animal = animalOf(stroll.who);

  it('is short, dry, clear, and has room for two', () => {
    expect(way.length).toBeGreaterThan(8);
    expect(way.length).toBeLessThan(15);
    let [free, all] = [0, 0];
    bodies[animal].x += 50;
    for (let i = 1; i < way.points.length; i++) expect(isClear(way.points[i - 1], way.points[i])).toBe(true);
    for (let s = 0; s < way.length; s += 0.2) {
      const [a, b] = [pointOn(way, s), pointOn(way, s + 0.1)];
      const side = (stroll.side === 'left' ? 1 : -1) / Math.max(0.001, far(a, b));
      for (const closeness of [-2, 0, 2]) {
        const apart = apartFor(closeness) * side;
        const there = { x: a.x + (b.z - a.z) * apart, z: a.z - (b.x - a.x) * apart };
        all++;
        if (canStep(there, there.x, there.z)) free++;
      }
    }
    expect(free / all).toBeGreaterThan(0.85);
  });

  const start = () => {
    const [x, z] = way.points.map((p) => [p.x, p.z])[0];
    const you = newYou(x, z);
    const me = newWalker(animal, 0.95);
    // Beside them, where one talks.
    setOut(me, you, stroll.side);
    return { you, me };
  };

  it.each([-2, 0, 2])('keeps them beside you all the way at closeness %s, also when you stop to think', (closeness) => {
    const { you, me } = start();
    const { seen, frame, check } = watch(me, 0.95);
    const apart = apartFor(closeness);
    const distances: number[] = [];
    let isBeside = true;
    for (let stop = 1; stop <= 5; stop++) {
      you.path = pathAlong(way, you, (way.length * stop) / 5);
      for (let i = 0; i < 60 * 9; i++) {
        steer(you, i > 100 ? THINK_PACE : STROLL_PACE);
        frame(you, () => void (me.mode === 'hop' ? hop(me, FRAME) : (isBeside &&= follow(me, you, way, apart, FRAME))));
        if (stop > 1 && you.speed > 0.5) distances.push(far(me, you));
      }
      // Standing still together.
      expect(you.speed).toBe(0);
      expect(me.speed).toBe(0);
      if (stop > 1) expect(Math.abs(far(me, you) - apart), `stop ${stop}`).toBeLessThan(0.45);
    }
    expect(isBeside).toBe(true);
    expect(far(you, way.points.at(-1)!)).toBeLessThan(0.3);
    expect(seen.nearest).toBeGreaterThan(0.45);
    expect(seen.slid / seen.way).toBeLessThan(0.03);
    distances.sort((a, b) => a - b);
    expect(Math.abs(distances[distances.length >> 1] - apart)).toBeLessThan(0.3);
    expect(distances.at(-1)).toBeLessThan(apart + 1);
    check();
  });

  it('never leads them through you or anything else, however you run about, and they get home', () => {
    let seed = 7;
    const random = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    const { you, me } = start();
    const { seen, frame, check } = watch(me, 0.95);
    let direction: number | null = null;
    for (let i = 0; i < 60 * 60; i++) {
      if (i % 40 === 0) {
        const { off } = progressOn(way, you);
        // Mostly somewhere, sometimes straight at them, sometimes nowhere.
        const luck = random();
        const back = pointOn(way, random() * way.length);
        direction = luck < 0.2 ? null : luck < 0.45 ? Math.atan2(me.x - you.x, me.z - you.z) : off > 4 ? Math.atan2(back.x - you.x, back.z - you.z) : random() * 7;
      }
      steer(you, 2.5, direction);
      frame(you, () => void (me.mode === 'hop' ? hop(me, FRAME) : follow(me, you, way, apartFor(1), FRAME)));
    }
    expect(seen.nearest).toBeGreaterThan(0.38);
    expect(seen.slid / seen.way).toBeLessThan(0.05);
    // You stay where you are, wherever that is.
    let frames = 0;
    do frame(you, () => (me.mode === 'hop' ? hop(me, FRAME) : goBack(me, you, FRAME)));
    while ((me.mode as string) !== 'home' && ++frames < 60 * 40);
    expect(me.mode).toBe('home');
    expect(far(me, me.home)).toBeLessThan(0.16);
    check();
  });
});

it('waits where it is while you are somewhere else, and looks at you', () => {
  const [stroll] = strolls;
  const way = wayOf(stroll.route);
  const me = newWalker(animalOf(stroll.who), 0.95);
  const you = newYou(...stroll.route[0]);
  setOut(me, you, stroll.side);
  for (let i = 0; i < 300; i++) follow(me, you, way, 1, FRAME);
  const { x, z } = me;
  Object.assign(you, { x: x + 6, z });
  for (let i = 0; i < 300; i++) expect(follow(me, you, way, 1, FRAME)).toBe(false);
  expect(far(me, { x, z })).toBeLessThan(0.05);
  expect(me.heading).toBeCloseTo(Math.PI / 2, 1);
});

it('waits for you to leave their place, and then stands there', () => {
  const me = newWalker('badger', 1.05);
  const you = newYou(me.home.x, me.home.z);
  setOut(me, you, 'left');
  Object.assign(me, { x: -1.6, z: -3.6 });
  for (let i = 0; i < 60 * 15; i++) goBack(me, you, FRAME);
  expect(me.mode).toBe('back');
  expect(far(me, you)).toBeGreaterThan(0.45);
  you.z += 4;
  for (let i = 0; i < 60 * 10; i++) goBack(me, you, FRAME);
  expect(me.mode).toBe('home');
});
