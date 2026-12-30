/** Softening and sharpening a sentence, played with the real content. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { askEvent, askScenes } from '../game/ask';
import { seeded, waysToSay } from '../game/fixture';
import { recordEvent } from '../game/progress';
import { partsOf } from '../game/repair';
import { faceFor, landingOf, sentenceOf } from '../game/tune';
import type { Landing } from '../game/tuneSchema';
import type { Mode, TuneRound } from '../game/types';
import { moodOf, planBeats } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const s = () => useGame.getState();
const round = () => s().rounds[s().index] as TuneRound;
const seat = () => s().situation!.cast.find((c) => c.id === round().speaker)!.seat;
const texts = (before: ReturnType<typeof s>) => partsOf(s(), before).map((part) => part.text);
const wayTo = (landing: Landing) => waysToSay(round()).find((on) => landingOf(round(), on) === landing)!;

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.spyOn(Math, 'random').mockImplementation(seeded(1));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** The other kind of extra round has had its turn last. */
const asked = () => recordEvent(s().progress, askEvent(askScenes('small-talk')[0].id), 'poor', Date.now() + 1);

function begin(mode?: Mode) {
  useGame.setState({ progress: asked() });
  s().openBriefing('small-talk', mode);
  s().start();
}
/** Goes straight to the round. */
function open() {
  begin();
  useGame.setState({ index: s().rounds.findIndex((r) => r.kind === 'tune') });
}

test('a usual meeting has one extra round, a dream has none', () => {
  begin();
  expect(s().rounds.filter((r) => r.kind === 'tune')).toHaveLength(1);
  expect(s().rounds.filter((r) => r.kind === 'ask')).toHaveLength(0);
  s().openMap();
  s().openBriefing('meeting-disagree', 'story');
  s().start();
  expect(s().rounds.filter((r) => r.kind === 'tune')).toHaveLength(0);
});

test('trying costs nothing: nobody speaks, and only the face of the listener changes', () => {
  open();
  const before = s();
  expect(before.pieces).toEqual([]);
  const faces = new Set<string>();
  for (const on of waysToSay(round())) {
    for (const id of s().pieces) s().toggle(id);
    expect(s().pieces).toEqual([]);
    for (const id of on) s().toggle(id);
    expect(s().pieces).toEqual(on);
    const { mood } = moodOf(s(), seat());
    const face = faceFor(round(), on);
    expect(mood).toBe({ hurt: -1.7, listening: 0.6, lost: -1 }[face]);
    faces.add(face);
    for (const other of ['left', 'middle', 'right'] as const) if (other !== seat()) expect(moodOf(s(), other)).toEqual({ mood: 0, hint: 0 });
  }
  expect(faces.size).toBe(3);
  expect(s()).toMatchObject({ moods: before.moods, feedback: null, utterance: before.utterance, progress: before.progress });
  s().toggle('unknown');
  expect(s().pieces).toHaveLength(waysToSay(round()).at(-1)!.length);
});

test('one that lands is said and answered, and warms them', () => {
  open();
  const prepared = upcoming(s()).map((line) => line.text);
  for (const id of wayTo('lands')) s().toggle(id);
  const before = s();
  s().say();
  const answer = sentenceOf(round(), before.pieces);
  expect(s().feedback).toMatchObject({ correct: true, answer, phraseId: null });
  expect(s().moods[round().speaker]).toBe(before.moods[round().speaker] + 1);
  expect(s().progress.diary[round().id]).toMatchObject({ times: 1, last: 'lands' });
  expect(texts(before)).toEqual([answer, round().outcomes.lands.say.en]);
  expect(planBeats(s(), before, 0).map((beat) => beat.voice)).toEqual(['you', seat()]);
  for (const text of texts(before)) expect(prepared).toContain(text);
  // Your pieces stay for the explanation, but cannot be changed any more.
  const done = s();
  s().toggle(before.pieces[0]);
  s().say();
  expect(s()).toBe(done);
  s().next();
  expect(s()).toMatchObject({ pieces: [], feedback: null });
});

test.each(['hard', 'soft', 'spoilt', 'missing'] as const)('%s costs a mood, but no phrase, and no repair is offered', (landing) => {
  open();
  const prepared = upcoming(s()).map((line) => line.text);
  for (const id of wayTo(landing)) s().toggle(id);
  const before = s();
  s().say();
  expect(s().feedback).toMatchObject({ correct: false, phraseId: null, why: round().outcomes[landing]!.why });
  expect(s().moods[round().speaker]).toBe(before.moods[round().speaker] - 1);
  expect(moodOf(s(), seat()).mood).toBe(-1);
  expect(s()).toMatchObject({ missed: [], misread: [], repair: null, repairs: 0 });
  expect(s().rounds).toBe(before.rounds);
  expect(s().progress.phrases).toBe(before.progress.phrases);
  expect(s().progress.diary[round().id].last).toBe(landing);
  // They react, and then you hear one that lands. Yours has no voice of its own.
  expect(texts(before)).toEqual([round().outcomes[landing]!.say.en, round().lands[0]]);
  for (const text of texts(before)) expect(prepared).toContain(text);
});

test('the plain sentence can be said, too', () => {
  open();
  s().say();
  expect(s().feedback).toMatchObject({ correct: false, answer: sentenceOf(round(), []) });
});

test('switching pieces does nothing in any other round', () => {
  begin();
  const before = s();
  s().toggle('sorry');
  s().say();
  expect(s()).toBe(before);
});
