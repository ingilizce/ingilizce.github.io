import { expect, test } from 'vitest';
import { AHEAD, BEAT, createConductor } from './conductor';
import { BAR, LENGTH, compose, type Note } from './tune';

const same = (a: Note[], b: Note[]) => JSON.stringify(a) === JSON.stringify(b);

test('a pass is always the same, lasts over a minute, and the next ones differ', () => {
  expect(same(compose(3), compose(3))).toBe(true);
  expect(LENGTH * BEAT).toBeGreaterThan(60);
  const passes = Array.from({ length: 6 }, (_, pass) => compose(pass));
  passes.forEach((notes, i) => passes.slice(i + 1).forEach((other) => expect(same(notes, other)).toBe(false)));
});

test('the notes are in order, inside the pass, and in one scale', () => {
  for (const notes of [0, 1, 2, 3].map(compose)) {
    notes.forEach(({ at, loud }, i) => {
      expect(at).toBeGreaterThanOrEqual(notes[i - 1]?.at ?? 0);
      expect(at).toBeLessThan(LENGTH);
      expect(loud).toBeGreaterThan(0);
      expect(loud).toBeLessThanOrEqual(1);
    });
    // F major. The B would be the only way out of it.
    const pitched = notes.filter(({ part }) => part !== 'shaker');
    expect(pitched.every(({ pitch }) => [5, 7, 9, 10, 0, 2, 4].includes(pitch % 12))).toBe(true);
  }
});

test('every bar has something, and the mallet never chatters or falls silent for long', () => {
  for (const notes of [0, 1, 2, 3].map(compose)) {
    for (let bar = 0; bar < LENGTH / BAR; bar++) {
      const inBar = notes.filter(({ at }) => Math.floor(at / BAR) === bar);
      expect(inBar.some(({ part }) => part === 'bass')).toBe(true);
      expect(inBar.filter(({ part }) => part === 'lead').length).toBeLessThanOrEqual(5);
    }
    const lead = notes.filter(({ part }) => part === 'lead').map(({ at }) => at);
    const rests = lead.slice(1).map((at, i) => at - lead[i]);
    expect(Math.max(...rests)).toBeLessThanOrEqual(2 * BAR);
  }
});

/** A clock we can move, and what was played on it. */
function rehearse() {
  let time = 0;
  const played: { note: Note; at: number; asked: number }[] = [];
  const conductor = createConductor(() => time, (note, at) => played.push({ note, at, asked: time }));
  const run = (seconds: number, step = 0.3) => {
    for (const end = time + seconds; time < end; time += step) conductor.tick();
  };
  return { conductor, played, run, jump: (seconds: number) => (time += seconds) };
}

test('notes are handed over early, once, and through the end of a pass', () => {
  const { conductor, played, run } = rehearse();
  conductor.start(0);
  run(LENGTH * BEAT + 10);
  played.forEach(({ at, asked }) => {
    expect(at).toBeGreaterThanOrEqual(asked);
    expect(at).toBeLessThan(asked + AHEAD);
  });
  const first = compose(0);
  expect(played.slice(0, first.length).map(({ note }) => note)).toEqual(first);
  expect(played[first.length].note).toEqual(compose(1)[0]);
  expect(played[first.length].at - played[0].at).toBeCloseTo(LENGTH * BEAT, 5);
});

test('after a freeze it goes on calmly, without the notes it missed', () => {
  const { conductor, played, run, jump } = rehearse();
  conductor.start(0);
  run(10);
  const before = played.length;
  jump(40);
  conductor.tick();
  const late = played.slice(before);
  expect(late[0].at).toBeGreaterThan(late[0].asked);
  expect(late.length).toBeLessThan(25);
  expect(late[0].note).toEqual(compose(0)[before]);
});

test('after a stop it starts with the bar it was in, even if the clock ran far ahead', () => {
  const { conductor, played, run, jump } = rehearse();
  conductor.start(0);
  run(5.5 * BAR * BEAT);
  expect(conductor.bar()).toBe(5);
  const before = played.length;
  jump(1000);
  const bar = conductor.bar();
  expect(bar).toBeLessThanOrEqual(6);
  conductor.start(bar);
  conductor.tick();
  expect(played[before].note.at).toBe(bar * BAR);
});
