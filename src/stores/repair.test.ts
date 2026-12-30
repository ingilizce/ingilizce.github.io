import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seeded, waysToSay } from '../game/fixture';
import { landingOf } from '../game/tune';
import type { Mode, Round } from '../game/types';
import { moodOf, planBeats } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const s = () => useGame.getState();
const round = () => s().rounds[s().index];
const seatOf = (id: string) => s().situation!.cast.find((c) => c.id === id)!.seat;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.spyOn(Math, 'random').mockImplementation(seeded(1));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function begin(mode?: Mode) {
  s().openBriefing('meeting-disagree', mode);
  s().start();
}
function answer(correct: boolean) {
  const r = round();
  if (r.kind === 'ask') return s().commit(r.commitments.find((one) => one.correct === correct)!.id);
  if (r.kind === 'tune') {
    useGame.setState({ pieces: waysToSay(r).find((on) => (landingOf(r, on) === 'lands') === correct)! });
    return s().say();
  }
  if ('options' in r) return s().choose(r.options.find((o) => o.correct === correct)!.id);
  if (r.kind !== 'build') throw new Error('a new player has nothing to recall');
  const { chunks } = s().situation!.phrases.find((p) => p.id === r.phraseId)!;
  for (const text of correct ? chunks : chunks.toReversed()) s().placeTile(r.tiles.find((t) => t.text === text)!.id);
  s().say();
}
/** Answers well until such a round is open. */
function goTo(isIt: (r: Round) => boolean) {
  while (!isIt(round())) {
    answer(true);
    s().next();
    if (s().screen !== 'meeting') throw new Error('no such round');
  }
}
const mend = (kind: string) => s().mend(s().repair!.options.find((o) => o.kind === kind)!.id);

test('only the usual meeting has rooms', () => {
  begin();
  expect(s().rounds.filter((r) => r.kind === 'room')).toHaveLength(2);
  for (const mode of ['story', 'dream'] as const) {
    s().openMap();
    begin(mode);
    expect(s().rounds.filter((r) => r.kind === 'room')).toHaveLength(0);
  }
});

test('a poor fit costs a mood, but the phrase is not missed and stays where it is', () => {
  begin();
  goTo((r) => r.kind === 'room');
  const { phraseId, speaker } = round();
  const { moods, progress, rounds } = s();
  answer(false);
  expect(s().feedback?.correct).toBe(false);
  expect(s().moods[speaker]).toBe(moods[speaker] - 1);
  expect(s().progress).toBe(progress);
  expect(s().rounds).toBe(rounds);
  expect(s().missed).toEqual([]);
  expect(s().misread).toEqual([phraseId]);
  // It is good English, so you hear yourself say it.
  expect(s().utterance).toMatchObject({ text: s().feedback!.answer, voice: 'you' });
  expect(s().repair).not.toBeNull();
});

test('a good repair brings back the mood of that answer and no more; the phrase is still missed', () => {
  begin();
  goTo((r) => r.kind === 'build');
  const { speaker, phraseId } = round();
  const before = s().moods;
  answer(false);
  const answered = s();
  const seat = seatOf(speaker);
  expect(moodOf(s(), seat).mood).toBeLessThan(0);
  const prepared = upcoming(s()).map((line) => line.text);

  mend('good');
  expect(s().moods).toEqual(before);
  expect(moodOf(s(), seat).mood).toBeGreaterThan(0);
  expect(s().missed).toEqual([phraseId]);
  expect(s().progress).toBe(answered.progress);
  expect(s().rounds.filter((r) => r.isReturn).map((r) => r.phraseId)).toEqual([phraseId]);
  expect(s().feedback).toBe(answered.feedback);
  const { said, reaction } = s().repair!.chosen!;
  for (const text of [...said, reaction.line.en]) expect(prepared).toContain(text);
  expect(planBeats(s(), answered, 0).map((beat) => beat.voice)).toEqual(['you', 'you', seat]);

  const mended = s();
  s().mend(s().repair!.options[0].id);
  expect(s()).toEqual(mended);
  s().next();
  expect(s().repair).toBeNull();
});

test('a bad repair changes nothing, and skipping is always possible', () => {
  begin();
  goTo((r) => r.kind === 'reply');
  answer(false);
  const { moods, index } = s();
  mend('sorry');
  expect(s().moods).toEqual(moods);
  expect(moodOf(s(), seatOf(round().speaker)).mood).toBeLessThan(0);
  s().next();
  expect(s().index).toBe(index + 1);
  goTo((r) => r.kind !== 'decode' && r.phraseId !== null);
  answer(false);
  expect(s().repair).not.toBeNull();
  s().next();
  expect(s()).toMatchObject({ repair: null, repairs: 1, index: expect.any(Number) });
});

test('nobody at the lowest mood is lifted by a repair', () => {
  begin();
  goTo((r) => r.kind === 'build');
  const { speaker } = round();
  useGame.setState({ moods: { ...s().moods, [speaker]: -2 } });
  answer(false);
  mend('defend');
  expect(s().moods[speaker]).toBe(-2);
  s().openMap();
  begin();
  goTo((r) => r.kind === 'build');
  useGame.setState({ moods: { ...s().moods, [round().speaker]: -2 } });
  answer(false);
  mend('good');
  expect(s().moods[round().speaker]).toBe(-2);
});

test('at most twice in a meeting, never the same words, and not in a decode, ask or tune round', () => {
  for (let seed = 0; seed < 60; seed++) {
    vi.mocked(Math.random).mockImplementation(seeded(seed));
    s().openMap();
    begin();
    const heard: string[] = [];
    for (let n = 0; s().screen === 'meeting'; n++) {
      if (n > 25) throw new Error('the meeting does not end');
      const isOther = round().kind === 'decode' || round().phraseId === null;
      answer(false);
      expect(s().repair !== null).toBe(!isOther && heard.length < 2);
      if (s().repair) {
        mend(n % 2 ? 'good' : 'defend');
        heard.push(s().repair!.id);
      }
      s().next();
    }
    expect(heard).toHaveLength(2);
    expect(new Set(heard).size).toBe(2);
  }
});

test('no repair in a dream or a story', () => {
  for (const mode of ['story', 'dream'] as const) {
    s().openMap();
    begin(mode);
    goTo((r) => r.kind === 'reply');
    answer(false);
    expect(s().feedback?.correct).toBe(false);
    expect(s().repair).toBeNull();
  }
});

test('all that a room can lead to is prepared', () => {
  begin();
  goTo((r) => r.kind === 'room');
  const open = round() as Extract<Round, { kind: 'room' }>;
  const lines = upcoming(s());
  for (const { text, reaction } of open.options) {
    expect(lines).toContainEqual({ text, voice: 'you' });
    expect(lines.map((line) => line.text)).toContain(reaction.en);
  }
  expect(lines[0].text).toBe(open.options.find((o) => o.correct)!.text);
  if (s().rounds[s().index + 1]) expect(lines.at(-1)!.text).toBe(s().rounds[s().index + 1].line.en);
});
