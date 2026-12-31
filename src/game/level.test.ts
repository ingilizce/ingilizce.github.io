import { expect, test } from 'vitest';
import { keywords } from './content';
import { grow, LEAVES } from './leaves';
import { C2_FROM, isPromotion, levelOf, STEPS, stepsInLevel, stepsOf, titleOf } from './level';
import { emptyProgress, recordAnswer, recordFind } from './progress';

const DAY = 86_400_000;
const found = (count: number) => keywords.slice(0, count).reduce((progress, { id }) => recordFind(progress, id, 0), emptyProgress());

test('you begin as an intern on level 1', () => {
  expect(levelOf(emptyProgress())).toBe(1);
  expect(stepsInLevel(emptyProgress())).toBe(0);
  expect(titleOf(1).en).toBe('Intern');
});

test('twelve leaves lift you by one level', () => {
  expect(levelOf(found(STEPS - 1))).toBe(1);
  expect(levelOf(found(STEPS))).toBe(2);
  expect(stepsInLevel(found(STEPS + 1))).toBe(1);
});

test('using a phrase or a word well counts three times, and a miss never takes a step back', () => {
  let progress = found(1);
  const steps: number[] = [];
  for (const [day, correct] of [true, false, true, true, true, false].entries()) {
    progress = recordAnswer(progress, keywords[0].id, correct, day * DAY, 'keywords');
    progress = recordAnswer(progress, 'see-your-point', correct, day * DAY);
    steps.push(stepsOf(progress));
  }
  expect(steps).toEqual([3, 3, 5, 7, 7, 7]);
});

test('a title stays until the next one', () => {
  expect(titleOf(2)).toBe(titleOf(1));
  expect(isPromotion(2)).toBe(false);
  expect(isPromotion(3)).toBe(true);
  expect(titleOf(99)).toBe(titleOf(24));
});

test('new words always come before those you know, also when saved progress is read', () => {
  const atFirst = grow([], emptyProgress(), 0, () => 0);
  for (const count of [16, 33, 40, 47, 48]) {
    const progress = found(count);
    const leaves = grow(atFirst, progress, 0, () => 0);
    expect(leaves).toHaveLength(LEAVES);
    expect(new Set(leaves.map(({ word }) => word)).size).toBe(LEAVES);
    expect(leaves.filter(({ word }) => !progress.keywords[word])).toHaveLength(Math.min(LEAVES, keywords.length - count));
  }
});

test('C2 words wait for their level, as long as there is something else', () => {
  const levels = (count: number) => grow([], found(count), 0, () => 0).map(({ word }) => keywords.find(({ id }) => id === word)!.level);
  expect(levels(0)).toHaveLength(LEAVES);
  expect(levels(0)).not.toContain('C2');
  expect(levelOf(found(STEPS * (C2_FROM - 1)))).toBe(C2_FROM);
  expect(levels(STEPS * (C2_FROM - 1))).toContain('C2');
});
