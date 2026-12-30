import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { findKeyword, folk, keywords } from '../game/content';
import { useGame } from './game';
import { sceneOf, useWords } from './words';
import { MEETING, useWorld } from './world';

const w = () => useWords.getState();
const saved = () => useGame.getState().progress.keywords;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  for (const store of [useGame, useWords, useWorld]) (store as typeof useWords).setState(store.getInitialState() as never, true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

test('a leaf is kept once, and its card closes', () => {
  w().collect('verdict');
  expect(w().card).toBe('verdict');
  expect(saved().verdict).toMatchObject({ box: 0, seen: 0 });
  w().closeCard();
  w().collect('verdict');
  expect(w().card).toBeNull();
});

test('without words there is nothing to practise', () => {
  w().practise('greta');
  expect(w().practice).toBeNull();
});

test('a right answer climbs once a day, a wrong one is explained and falls', () => {
  w().collect('verdict');
  w().practise('greta');
  expect(w().practice!.options.toSorted()).toEqual(['in-order-to', 'iron-out', 'verdict']);
  w().answer('leverage');
  expect(w().practice!.answer).toBeNull();
  w().answer('verdict');
  expect(sceneOf(w().practice!)).toMatchObject({ isRight: true, reply: 'So, what was the final verdict?' });
  w().answer('iron-out');
  expect(saved().verdict).toMatchObject({ box: 1, seen: 1, missed: 0 });
  w().practise('greta');
  w().answer('iron-out');
  expect(sceneOf(w().practice!).isRight).toBe(false);
  expect(saved().verdict).toMatchObject({ box: 0, seen: 2, missed: 1 });
});

test('every word comes round, never twice in a row, and never while a question is open', () => {
  keywords.forEach(({ id }) => w().collect(id));
  const met: string[] = [];
  for (let i = 0; i < keywords.length; i++) {
    w().practise('otto');
    const { word } = w().practice!;
    w().practise('otto');
    expect(w().practice!.word).toBe(word);
    met.push(word);
    w().answer(word);
  }
  expect(new Set(met).size).toBe(keywords.length);
});

test('E closes the card first, then goes on; walking away ends the practice', () => {
  const world = () => useWorld.getState();
  world().enter();
  world().setNear(folk[0].id);
  w().collect('albeit');
  world().act();
  expect(w().card).toBeNull();
  expect(world().talk).toBeNull();
  world().act();
  expect(world().talk).toEqual({ id: folk[0].id, line: 0 });
  world().practise();
  expect(world().talk).toBeNull();
  expect(w().practice).toMatchObject({ who: folk[0].id, word: 'albeit' });
  world().act();
  expect(w().practice!.answer).toBeNull();
  world().setNear(MEETING);
  expect(w().practice).toBeNull();
});

test('every answer reads as a sentence', () => {
  for (const { id, uses } of keywords) for (const { who } of uses) {
    const { reply } = sceneOf({ word: id, who, options: [], answer: id });
    expect(reply).toContain(findKeyword(id).text);
    expect(reply).toMatch(/^[A-Z].*[.?]$/);
  }
});
