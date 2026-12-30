import { afterEach, expect, test, vi } from 'vitest';
import { emptyProgress, isDue, loadProgress, parseProgress, recordAnswer, recordEvent, recordMeeting, saveProgress } from './progress';

const DAY = 86_400_000;
const NOW = 1000 * DAY;
afterEach(() => vi.unstubAllGlobals());

test('a phrase climbs one box when due, not twice in one meeting, and falls to 0 on a miss', () => {
  let p = recordAnswer(emptyProgress(), 'a', true, NOW);
  p = recordAnswer(p, 'a', true, NOW + 60_000);
  expect(p.phrases.a).toEqual({ box: 1, seen: 2, missed: 0, lastSeen: NOW });
  expect(isDue(p.phrases.a, NOW + DAY / 3)).toBe(false);
  p = recordAnswer(p, 'a', true, NOW + 2 * DAY);
  expect(p.phrases.a.box).toBe(2);
  p = recordAnswer(p, 'a', false, NOW + 2 * DAY);
  expect(p.phrases.a).toMatchObject({ box: 0, missed: 1 });
  expect(isDue(p.phrases.a, NOW + 2 * DAY)).toBe(true);
});

test('playing three times a day still teaches a phrase', () => {
  let p = emptyProgress();
  for (let play = 0; play < 90; play++) p = recordAnswer(p, 'a', true, NOW + (play * DAY) / 3);
  expect(p.phrases.a.box).toBe(5);
});

test('the best ending is kept', () => {
  let p = recordMeeting(emptyProgress(), 'm', 'okay');
  p = recordMeeting(p, 'm', 'great');
  p = recordMeeting(p, 'm', 'bad');
  expect(p.situations.m).toEqual({ played: 3, best: 'great' });
});

const good = { box: 2, seen: 3, missed: 1, lastSeen: NOW };
const file = (phrases: unknown, situations: unknown = {}, version: unknown = 3, diary: unknown = {}) =>
  JSON.stringify({ version, phrases, keywords: {}, situations, diary });

test('the diary keeps how often and how it ended last', () => {
  let p = recordEvent(emptyProgress(), 'nap', 'bad', NOW);
  p = recordEvent(p, 'nap', 'great', NOW + DAY);
  expect(p.diary.nap).toEqual({ times: 2, last: 'great', at: NOW + DAY });
  expect(parseProgress(JSON.stringify(p))).toEqual(p);
});

test('progress from before the diary is still read', () => {
  const old = JSON.stringify({ version: 2, phrases: { a: good }, keywords: { b: good }, situations: {} });
  expect(parseProgress(old)).toEqual({ version: 3, phrases: { a: good }, keywords: { b: good }, situations: {}, diary: {} });
});

test('valid progress survives a round trip, unknown phrase ids included', () => {
  const text = file({ 'from-the-future': good }, { m: { played: 1, best: 'okay' } });
  expect(JSON.stringify(parseProgress(text))).toBe(text);
});

test('progress from before the keywords is still read', () => {
  const old = JSON.stringify({ version: 1, phrases: { a: good }, situations: {} });
  expect(parseProgress(old)).toEqual({ version: 3, phrases: { a: good }, keywords: {}, situations: {}, diary: {} });
});

test.each([
  ['not json', 'hello'],
  ['null', 'null'],
  ['array of phrases', file([good])],
  ['no situations', JSON.stringify({ version: 1, phrases: {} })],
  ['no keywords', JSON.stringify({ version: 2, phrases: {}, situations: {} })],
  ['other version', file({}, {}, 4)],
  ['no diary', JSON.stringify({ version: 3, phrases: {}, keywords: {}, situations: {} })],
  ['diary without an ending', file({}, {}, 3, { nap: { times: 1, at: NOW } })],
  ['box out of range', file({ a: { ...good, box: 6 } })],
  ['text instead of a number', file({ a: { ...good, seen: '3' } })],
  ['more missed than seen', file({ a: { ...good, missed: 4 } })],
  ['__proto__ key', `{"version":1,"phrases":{"__proto__":${JSON.stringify(good)}},"situations":{}}`],
  ['constructor key', file({ constructor: good })],
  ['unknown ending', file({}, { m: { played: 1, best: 'toString' } })],
])('import rejects: %s', (_, text) => expect(parseProgress(text)).toBeNull());

test('blocked, full or corrupt storage never throws', () => {
  vi.stubGlobal('localStorage', undefined);
  expect(loadProgress()).toBeNull();
  saveProgress(emptyProgress());
  vi.stubGlobal('localStorage', {
    getItem: () => '{"version":1,"phr',
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  });
  expect(loadProgress()).toBeNull();
  saveProgress(emptyProgress());
});
