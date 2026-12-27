import { beforeEach, expect, test } from 'vitest';
import { placePosition } from '../lesson/layout';
import { LISTEN_TASKS, MOVABLES, NOUNS, SAY_TASKS, SPOTS, commandTr, describe as say, isSpot } from '../lesson/words';
import { currentTask, isPhaseDone, useLesson } from './lesson';

const s = () => useLesson.getState();
beforeEach(() => useLesson.setState(useLesson.getInitialState(), true));

test('sentences', () => {
  const c = { movable: 'cat', prep: 'next to', anchor: 'box' } as const;
  expect(say(c)).toBe('The cat is next to the box.');
  expect(commandTr(c)).toBe('Kediyi kutunun yanına koy.');
});

test('every task is physically possible', () => {
  for (const t of [...LISTEN_TASKS, ...SAY_TASKS]) expect(isSpot(t)).toBe(true);
});

test('no two objects can occupy the same position', () => {
  const all = [null, ...SPOTS].flatMap((p) => MOVABLES.map((m) => placePosition(m, p)));
  for (const [i, a] of all.entries())
    for (const b of all.slice(i + 1)) expect(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])).toBeGreaterThan(0.24);
});

test('meet ends after all nouns; picking is disabled there', () => {
  s().pick('cat');
  expect(s().held).toBeNull();
  NOUNS.forEach((n) => s().tap(n));
  expect(isPhaseDone(s())).toBe(true);
});

test('move ends after all four prepositions', () => {
  s().goTo('move');
  for (const spot of SPOTS) {
    s().pick('cat');
    s().drop(spot);
  }
  expect(isPhaseDone(s())).toBe(true);
});

test('listen: wrong answer still moves the object and can be retried; full run completes', () => {
  s().goTo('listen');
  s().pick('cat');
  s().drop({ prep: 'on', anchor: 'table' });
  expect(s().feedback?.kind).toBe('wrong');
  expect(s().places.cat).toEqual({ prep: 'on', anchor: 'table' });
  for (;;) {
    const t = currentTask(s())!;
    s().pick(t.movable);
    s().drop(t);
    expect(s().feedback?.kind).toBe('correct');
    if (isPhaseDone(s())) break;
    s().nextTask();
  }
  expect(s().taskIndex).toBe(LISTEN_TASKS.length - 1);
});

test('say: impossible sentences are refused without moving anything', () => {
  s().goTo('say');
  s().say({ movable: 'cup', prep: 'in', anchor: 'table' });
  expect(s().feedback?.kind).toBe('impossible');
  expect(s().places.cup).toBeNull();
  for (const t of SAY_TASKS) {
    s().say(t);
    expect(s().feedback?.kind).toBe('correct');
    s().nextTask();
  }
  expect(isPhaseDone(s())).toBe(true);
});

test('a task whose object is already in place sends it home first', () => {
  s().goTo('listen');
  s().pick('ball');
  s().drop({ prep: 'under', anchor: 'table' });
  s().pick('cat');
  s().drop({ prep: 'in', anchor: 'box' });
  s().nextTask();
  expect(s().places.ball).toBeNull();
});
