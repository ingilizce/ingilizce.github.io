import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { findKeyword, folk, keywords } from '../game/content';
import { LEAVES } from '../game/leaves';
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

test('for every leaf you keep, another one grows', () => {
  for (let i = 0; i < keywords.length + 5; i++) {
    const before = w().leaves;
    const { word, place } = before.find((leaf) => !saved()[leaf.word]) ?? before[0];
    w().pickUp(word);
    w().goOn();
    puzzleOf(findKeyword(word)).parts.forEach(w().place);
    const { leaves, find } = w();
    expect(leaves).toHaveLength(LEAVES);
    expect(new Set(leaves.map((leaf) => leaf.place)).size).toBe(LEAVES);
    expect(leaves.some((leaf) => leaf.word === word)).toBe(false);
    const [grown, ...others] = leaves.filter((leaf) => !before.includes(leaf));
    expect(others).toEqual([]);
    expect(find!.grown).toBe(grown.place);
    expect(grown.place).not.toBe(place);
    w().goOn();
  }
  expect(Object.keys(saved())).toHaveLength(keywords.length);
});

test('a word that comes back is put together from memory, and counts as an answer', () => {
  keywords.forEach(({ id }) => learn(id));
  const [first, second] = w().leaves;
  const play = (id: string, slip: boolean) => {
    const { parts, decoys } = puzzleOf(findKeyword(id));
    w().pickUp(id);
    expect(w().find).toMatchObject({ isAgain: true });
    expect(w().find!.pieces).not.toBeNull();
    if (slip) w().place(decoys[0]);
    parts.forEach(w().place);
    w().goOn();
  };
  play(first.word, false);
  expect(saved()[first.word]).toMatchObject({ box: 1, seen: 1, missed: 0 });
  play(second.word, true);
  expect(saved()[second.word]).toMatchObject({ box: 0, seen: 1, missed: 1 });
});

test('leaves follow the progress when it is read or reset', () => {
  const [{ word }] = w().leaves;
  useGame.getState().collectKeyword(word);
  expect(w().leaves).toHaveLength(LEAVES);
  expect(w().leaves.some((leaf) => leaf.word === word)).toBe(false);
  keywords.forEach(({ id }) => learn(id));
  useGame.getState().resetProgress();
  expect(w().leaves).toHaveLength(LEAVES);
  expect(saved()).toEqual({});
});

test('the leaf or the answer that completes the rack says so', () => {
  const ids = keywords.slice(0, 12).map(({ id }) => id);
  ids.slice(0, 11).forEach(learn);
  w().practise('pip');
  const { word, options } = w().practice!;
  w().answer(options.find((id) => id !== word)!);
  expect(w().practice!.risen).toBeNull();
  w().pickUp(ids[11]);
  w().goOn();
  puzzleOf(findKeyword(ids[11])).parts.forEach(w().place);
  expect(w().find!.risen).toBe(2);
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
    const { reply } = sceneOf({ word: id, who, options: [], answer: id, risen: null });
    expect(reply).toContain(findKeyword(id).text);
    expect(reply).toMatch(/^[A-Z].*[.?]$/);
  }
});
