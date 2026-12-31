import { describe, expect, it } from 'vitest';
import json from '../content/scenes/calls.json';
import forest from '../scenes/forest.json';
import { bushes } from '../scenes/hideouts';
import { can, post } from '../scenes/telephone';
import { canStep, findPath, heightAt } from '../scenes/walk';
import { tableSituation } from '../stores/world';
import { PHONE, PHONE_REACH, RIGHT, callKey, holeFor, isAtPhone, pickCall, wordsOf } from './calls';
import { callsSchema } from './callsSchema';
import { folk } from './content';
import { places as leafPlaces } from './leaves';
import { overheard } from './overhear';
import { emptyProgress, recordEvent } from './progress';

const { calls, stand } = callsSchema.parse(json);
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);

describe('the telephone', () => {
  const [x, z] = stand;
  const from = ([a, b]: number[]) => Math.hypot(a - x, b - z);

  it('can be reached on foot', () => {
    expect(canStep({ x, z }, x, z)).toBe(true);
    const end = findPath({ x: forest.spawn[0], z: forest.spawn[1] }, { x, z }).at(-1)!;
    expect(isAtPhone(end.x, end.z)).toBe(true);
  });

  it('is near nothing else', () => {
    // As for the hiding places in overhear.test.ts, with the distances of Player.tsx.
    for (const { animal } of folk) expect(from(forest.folk[animal as keyof typeof forest.folk])).toBeGreaterThan((animal === 'frog' ? 3.6 : 1.6) + PHONE_REACH);
    expect(from(forest.clearing)).toBeGreaterThan(2.3 + PHONE_REACH);
    for (const { at } of leafPlaces) expect(from(at)).toBeGreaterThan(3);
    for (const { at } of overheard.spots) expect(from(at)).toBeGreaterThan(3);
    for (const { shrubs } of bushes) for (const shrub of shrubs) expect(from([shrub.x, shrub.z])).toBeGreaterThan(2);
    expect([...folk, ...tableSituation.cast, ...overheard.spots, { id: 'meeting' }].map((one) => one.id)).not.toContain(PHONE);
  });

  it('hangs on its post, in front of you and out of the way', () => {
    // The post itself is one of the things one cannot walk through.
    expect(forest.blocks.some(([a, b]) => a === post.x && b === post.z)).toBe(true);
    expect(Math.hypot(can.x - post.x, can.z - post.z)).toBeLessThan(0.5);
    expect(from([can.x, can.z])).toBeLessThan(from([post.x, post.z]));
    expect(from([can.x, can.z])).toBeGreaterThan(0.4);
    expect(Math.abs(heightAt(x, z) - post.y)).toBeLessThan(0.15);
  });
});

describe('the calls', () => {
  it('are ten, by everybody at the table, from easy to hard', () => {
    expect(calls).toHaveLength(10);
    expectUnique(calls.map(({ id }) => id));
    expect([...new Set(calls.map(({ who }) => who))].sort()).toEqual(tableSituation.cast.map(({ id }) => id).sort());
    const share = (some: typeof calls) => some.reduce((sum, { short }) => sum + short.length, 0);
    expect(share(calls.slice(5))).toBeGreaterThan(share(calls.slice(0, 5)));
  });

  /** Shown in one spelling and spoken in another, because the voices cannot read the first. */
  const RESPELLED: Record<string, [string, string]> = { 'free-ride': ['Didja', 'Did ya'], 'fly-them-home': ['Whaddaya', 'What do ya'] };

  describe.each(calls)('$id', (call) => {
    const words = wordsOf(call);

    it('has every short word in its line, explained once', () => {
      expectUnique(call.short.map(({ word }) => word));
      for (const { word, full } of call.short) {
        expect(words.map(({ text }) => text)).toContain(word);
        expect(full.toLowerCase()).not.toBe(word.toLowerCase());
      }
    });

    it('is the careful line once the short words are in full', () => {
      expect(words.map(({ text, full }) => full ?? text).join(' ')).toBe(call.careful.say);
    });

    it('is shown as it is spoken, but for spellings the voices do not know', () => {
      const [shown, spoken] = RESPELLED[call.id] ?? ['', ''];
      expect(call.shown?.replace(shown, spoken) ?? call.say.en).toBe(call.say.en);
      expect(!!call.shown).toBe(call.id in RESPELLED);
    });

    it('fits on the screen', () => {
      for (const text of [call.say.en, call.careful.say]) expect(text.length).toBeLessThanOrEqual(80);
      expect(call.say.tr.length).toBeLessThanOrEqual(100);
      for (const { text } of call.answers) expect(text.length).toBeLessThanOrEqual(45);
      for (const { why } of call.answers) for (const text of [why.en, why.tr]) expect(text.length).toBeLessThanOrEqual(160);
    });

    it('has three different answers and does not call you by name', () => {
      expectUnique(call.answers.map(({ text }) => text.toLowerCase()));
      expect(JSON.stringify(call)).not.toMatch(/[{]name[}]/);
    });

    it('explains every answer with words from the line', () => {
      for (const { why } of call.answers) for (const text of [why.en, why.tr]) expect(text).toMatch(/“[^”]+”/);
      // The right one always shows what was short in full.
      expect(call.short.some(({ full }) => call.answers[RIGHT].why.en.toLowerCase().includes(full.toLowerCase()) || call.answers[RIGHT].why.en.includes("'ve"))).toBe(true);
    });
  });
});

it('gives holes away in three sizes only', () => {
  const holes = new Set(calls.flatMap((call) => wordsOf(call)).flatMap(({ text, full }) => [holeFor(text), holeFor(full ?? text)]));
  expect(holes.size).toBe(3);
  for (const hole of holes) expect(hole).toMatch(/^_+$/);
});

describe('which call is next', () => {
  const record = (entries: [number, string, number][]) =>
    entries.reduce((sum, [i, how, at]) => recordEvent(sum, callKey(calls[i]), how, at), emptyProgress());

  it('is the first new one', () => {
    expect(pickCall(emptyProgress())).toEqual(calls[0]);
    expect(pickCall(record([[0, 'understood', 5]]))).toEqual(calls[1]);
  });

  it('is one you did not understand before any new one, the oldest first', () => {
    expect(pickCall(record([[0, 'understood', 1], [2, 'missed', 9], [1, 'missed', 12]]))).toEqual(calls[2]);
  });

  it('is the one heard longest ago when you understood them all', () => {
    expect(pickCall(record(calls.map((_, i) => [i, 'understood', i === 6 ? 1 : 10 + i])))).toEqual(calls[6]);
  });
});
