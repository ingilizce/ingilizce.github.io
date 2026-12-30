import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { findKeyword, folk, keywords } from '../game/content';
import { puzzleOf } from '../game/practice';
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

/** Finds a leaf and does its exercise without a mistake. */
function learn(id: string) {
  w().pickUp(id);
  w().goOn();
  puzzleOf(findKeyword(id)).parts.forEach(w().place);
  w().goOn();
}

test('a leaf is kept only when its word is whole again', () => {
  w().pickUp('put-off');
  w().place('put');
  expect(w().find).toMatchObject({ word: 'put-off', pieces: null, placed: 0 });
  w().goOn();
  expect(w().find!.pieces!.toSorted()).toEqual(['from', 'of', 'off', 'put']);
  w().place('of');
  w().place('off');
  expect(w().find).toMatchObject({ placed: 0, refused: ['of', 'off'] });
  w().place('put');
  w().place('put');
  w().goOn();
  expect(w().find).toMatchObject({ placed: 1, refused: [] });
  expect(saved()['put-off']).toBeUndefined();
  w().place('off');
  expect(saved()['put-off']).toMatchObject({ box: 0, seen: 0, missed: 0 });
  w().goOn();
  w().pickUp('put-off');
  expect(w().find).toBeNull();
});

test('a leaf let go halfway can be found again, from the start', () => {
  w().pickUp('albeit');
  w().goOn();
  w().place('al');
  w().pickUp('albeit');
  expect(w().find!.placed).toBe(1);
  w().letGo();
  expect(saved().albeit).toBeUndefined();
  w().pickUp('albeit');
  expect(w().find).toMatchObject({ pieces: null, placed: 0 });
});

test('every word can be learned', () => {
  keywords.forEach(({ id }) => learn(id));
  expect(Object.keys(saved())).toHaveLength(keywords.length);
});

test('without words there is nothing to practise', () => {
  w().practise('greta');
  expect(w().practice).toBeNull();
});

test('a right answer climbs once a day, a wrong one is explained and falls', () => {
  learn('verdict');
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
  keywords.forEach(({ id }) => learn(id));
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

test('E takes you from the card to its exercise, then goes on; walking away ends the practice', () => {
  const world = () => useWorld.getState();
  world().enter();
  world().setNear(folk[0].id);
  w().pickUp('albeit');
  world().act();
  expect(w().find!.pieces).not.toBeNull();
  world().act();
  world().practise();
  expect(w().practice).toBeNull();
  ['al', 'be', 'it'].forEach(w().place);
  world().act();
  expect(w().find).toBeNull();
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
