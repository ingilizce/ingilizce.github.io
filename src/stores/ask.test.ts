/** Asking before you promise, played with the real content. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seeded } from '../game/fixture';
import { recordEvent } from '../game/progress';
import { lastAnswer, partsOf } from '../game/repair';
import { tuneEvent, tuneScenes } from '../game/tune';
import type { AskQuestion, AskRound, Mode } from '../game/types';
import { moodOf, planBeats } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const s = () => useGame.getState();
const round = () => s().rounds[s().index] as AskRound;
const seat = () => s().situation!.cast.find((c) => c.id === round().speaker)!.seat;
const questions = (kind: AskQuestion['kind']) => round().questions.filter((question) => question.kind === kind);
const promise = (correct: boolean) => round().commitments.find((one) => one.correct === correct)!;
const texts = (before: ReturnType<typeof s>) => partsOf(s(), before).map((part) => part.text);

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
const tuned = () => recordEvent(s().progress, tuneEvent(tuneScenes('meeting-disagree')[0].id), 'lands', Date.now() + 1);

function begin(mode?: Mode) {
  useGame.setState({ progress: tuned() });
  s().openBriefing('meeting-disagree', mode);
  s().start();
}
/** Goes straight to the round. */
function open() {
  begin();
  useGame.setState({ index: s().rounds.findIndex((r) => r.kind === 'ask') });
}

test('a usual meeting has one, a story and a dream have none', () => {
  begin();
  expect(s().rounds.filter((r) => r.kind === 'ask')).toHaveLength(1);
  for (const mode of ['story', 'dream'] as const) {
    s().openMap();
    begin(mode);
    expect(s().rounds.filter((r) => r.kind === 'ask')).toHaveLength(0);
  }
});

test('a useful question is said and answered, and costs nothing', () => {
  open();
  const before = s();
  const [question] = questions('useful');
  const prepared = upcoming(s()).map((line) => line.text);
  s().ask(question.id);
  expect(s().asked).toEqual([question]);
  expect(s().moods).toEqual(before.moods);
  expect(s().feedback).toBeNull();
  expect(lastAnswer(s())).toBe(question);
  expect(texts(before)).toEqual([question.said[0], question.reaction.line.en]);
  for (const text of texts(before)) expect(prepared).toContain(text);
  expect(planBeats(s(), before, 0).map((beat) => beat.voice)).toEqual(['you', seat()]);
  expect(moodOf(s(), seat()).mood).toBeGreaterThan(0);
  // Heard again: only your own line.
  const asked = s();
  s().repeat();
  expect(texts(asked)).toEqual([question.said[0]]);
});

test('a clumsy question costs a mood, and nobody hears it in your voice', () => {
  open();
  const before = s();
  const [trap] = questions('trap');
  s().ask(trap.id);
  expect(s().moods).toEqual({ ...before.moods, [round().speaker]: -1 });
  expect(moodOf(s(), seat()).mood).toBe(-1);
  expect(texts(before)).toEqual([trap.reaction.line.en]);
  expect(planBeats(s(), before, 0).map((beat) => beat.voice)).toEqual([seat()]);
});

test('two questions at most, none of them twice, and none after the promise', () => {
  open();
  const [a, b] = questions('useful');
  s().ask(a.id);
  s().ask(a.id);
  s().ask('unknown');
  expect(s().asked).toEqual([a]);
  s().ask(b.id);
  s().ask(questions('idle')[0].id);
  expect(s().asked).toEqual([a, b]);
  s().commit('unknown');
  expect(s().feedback).toBeNull();
  s().commit(promise(true).id);
  const done = s();
  s().commit(promise(false).id);
  s().ask(questions('idle')[0].id);
  expect(s()).toBe(done);
});

test('a promise that fits warms them, and the diary knows how you got there', () => {
  open();
  for (const { id } of questions('useful')) s().ask(id);
  const before = s();
  const { id, text, reaction } = promise(true);
  s().commit(id);
  expect(s().feedback).toMatchObject({ correct: true, answer: text, phraseId: null });
  expect(s().moods[round().speaker]).toBe(before.moods[round().speaker] + 1);
  expect(s().progress.diary[round().id]).toMatchObject({ times: 1, last: 'informed' });
  expect(texts(before)).toEqual([text, reaction.en]);
  s().next();
  expect(s()).toMatchObject({ asked: [], feedback: null });
  expect(partsOf(s(), before)).toHaveLength(1);
});

test('one that does not fit costs a mood, but it is no missed phrase and no repair is offered', () => {
  open();
  const before = s();
  s().commit(promise(false).id);
  expect(s().moods[round().speaker]).toBe(before.moods[round().speaker] - 1);
  expect(s()).toMatchObject({ missed: [], misread: [], repair: null, repairs: 0 });
  expect(s().rounds).toBe(before.rounds);
  expect(s().progress.phrases).toBe(before.progress.phrases);
  expect(s().progress.diary[round().id].last).toBe('poor');
  expect(texts(before)).toEqual([promise(false).text, promise(false).reaction.en]);
  s().next();
  expect(s().index).toBe(before.index + 1);
});

test('asking and promising do nothing in any other round', () => {
  begin();
  const { id } = s().rounds.find((r) => r.kind === 'ask')!;
  const before = s();
  s().ask(`${id}-question-0`);
  s().commit(`${id}-0`);
  expect(s()).toBe(before);
});

test('the next meeting brings the other scene', () => {
  open();
  const { id } = round();
  s().commit(promise(true).id);
  s().openMap();
  open();
  expect(round().id).not.toBe(id);
});
