/** Typing from memory and dreaming, played with the real content. */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { dream } from '../game/dream';
import { seeded } from '../game/fixture';
import { silence } from '../game/recall';
import type { PhraseRound, Progress } from '../game/types';
import { moodOf } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const SITUATION = 'meeting-disagree';
const s = () => useGame.getState();
const round = () => s().rounds[s().index] as PhraseRound;
const phrase = () => s().situation!.phrases.find((p) => p.id === round().phraseId)!;
const saved = () => s().progress.phrases[round().phraseId];

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.spyOn(Math, 'random').mockImplementation(seeded(4));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Opens a meeting in which every phrase has this box, at the first round where one types. */
function typeIn(box: number) {
  s().openBriefing(SITUATION);
  const phrases = Object.fromEntries(s().situation!.phrases.map((p) => [p.id, { box, seen: 5, missed: 0, lastSeen: 0 }]));
  useGame.setState({ progress: { ...s().progress, phrases } });
  s().start();
  while (round().kind !== 'recall') {
    const { options } = round() as Extract<ReturnType<typeof round>, { kind: 'reply' }>;
    s().choose(options.find((o) => o.correct)!.id);
    s().next();
  }
}
const hintAll = (count: number) => Array.from({ length: count }, () => s().hint(''));

test('the phrase from memory: they like it, it climbs, and you hear it', () => {
  typeIn(3);
  const { speaker } = round();
  const before = s().moods[speaker];
  s().recall('   ');
  expect(s().feedback).toBeNull();
  hintAll(1);
  s().recall(phrase().text.toLowerCase());
  expect(s().feedback).toMatchObject({ correct: true, note: undefined });
  expect(s().moods[speaker]).toBe(before + 1);
  expect(saved().box).toBe(4);
  expect(s().missed).toEqual([]);
  expect(s().utterance).toMatchObject({ text: phrase().text, voice: 'you' });
  s().next();
  expect(s().revealed).toEqual([]);
});

test('with half of the words shown they still like it, but the phrase starts again and comes back', () => {
  typeIn(5);
  const { phraseId, speaker } = round();
  const before = s().moods[speaker];
  hintAll(phrase().text.split(' ').length);
  s().recall(phrase().text);
  expect(s().feedback?.correct).toBe(true);
  expect(s().feedback?.note).toBeDefined();
  expect(s().moods[speaker]).toBe(before + 1);
  expect(saved().box).toBe(0);
  expect(s().missed).toEqual([phraseId]);
  expect(s().rounds.find((r) => r.isReturn)).toMatchObject({ phraseId, kind: 'build' });
});

test('a known mistake is answered like the trap; a wrong sentence puzzles them; every reaction was prepared', () => {
  typeIn(3);
  const prepared = upcoming(s()).map((line) => line.text);
  const start = s();
  const [trap] = phrase().traps;
  s().recall(trap.text);
  expect(s().feedback).toMatchObject({ correct: false, trap: trap.kind, why: trap.why, reaction: { line: trap.reaction } });
  expect(prepared).toEqual(expect.arrayContaining([phrase().text, trap.reaction.en]));
  useGame.setState(start, true);
  s().recall('bananas');
  expect(s().feedback?.trap).toBeUndefined();
  expect(prepared).toContain(s().feedback!.reaction!.line.en);
  expect(saved().box).toBe(0);
});

test('nobody is stuck: you may always say that you do not remember', () => {
  typeIn(5);
  const prepared = upcoming(s()).map((line) => line.text);
  s().giveUp();
  expect(s().feedback).toMatchObject({ correct: false, why: phrase().use });
  expect(silence.map(({ say }) => say)).toContainEqual(s().feedback!.reaction!.line);
  expect(prepared).toContain(s().feedback!.reaction!.line.en);
  expect(saved().box).toBe(0);
  const { index } = s();
  s().next();
  expect(s().index).toBe(index + 1);
});

function sleep() {
  const progress: Progress = { ...s().progress, situations: { [SITUATION]: { played: 1, best: 'okay' } }, diary: { [SITUATION]: { times: 1, last: 'okay', at: 1 } } };
  useGame.setState({ progress });
  s().openBriefing(SITUATION, 'dream');
  s().start();
}
function dreamThrough(isRude: (n: number) => boolean) {
  for (let n = 0; s().screen === 'meeting'; n++) {
    const now = round();
    if (now.kind !== 'reply') throw new Error('only choices');
    const prepared = upcoming(s()).map((line) => line.text);
    s().choose(now.options.find((o) => o.correct === isRude(n))!.id);
    expect(prepared).toContain(s().feedback!.reaction!.line.en);
    expect(prepared[0]).toBe(s().utterance!.text);
    s().next();
  }
}

test('nobody dreams of a meeting they have not been to', () => {
  s().openBriefing(SITUATION, 'dream');
  expect(s()).toMatchObject({ screen: 'map', situation: null });
});

test('a dream: rude answers offend everybody, which is the great ending, and only the diary hears of it', () => {
  sleep();
  const { phrases, situations, diary } = s().progress;
  expect(s().rounds).toHaveLength(6);
  s().choose((round() as { options: { id: string; correct: boolean }[] }).options.find((o) => o.correct)!.id);
  expect(s().moods[round().speaker]).toBe(-1);
  expect(s().utterance).toMatchObject({ voice: 'you', text: dream.rude.find((one) => one.phrase === round().phraseId)!.say });
  const { seat } = s().situation!.cast.find((c) => c.id === round().speaker)!;
  expect(moodOf(s(), seat).mood).toBe(-1);
  s().next();
  dreamThrough(() => true);
  expect(Object.values(s().moods)).toEqual([-2, -2, -2]);
  expect(s()).toMatchObject({ screen: 'result', mode: 'dream', ending: 'great' });
  expect(moodOf(s(), seat).mood).toBe(-2);
  expect(s().progress.phrases).toEqual(phrases);
  expect(s().progress.situations).toEqual(situations);
  expect(s().progress.diary).toMatchObject({ ...diary, dream: { times: 1, last: 'great' } });
  s().openMap();
  expect(s()).toMatchObject({ screen: 'map', mode: 'talk', ending: null });
});

test('being polite spoils the dream; missed lines do not come back; one can dream on', () => {
  sleep();
  dreamThrough(() => false);
  expect(s()).toMatchObject({ ending: 'bad' });
  expect(s().rounds).toHaveLength(6);
  s().start();
  expect(s()).toMatchObject({ screen: 'meeting', mode: 'dream' });
  expect(s().rounds).toHaveLength(6);
});

test('leaving in the middle wakes you up, and nothing is written down', () => {
  sleep();
  const before = s().progress;
  s().choose((round() as { options: { id: string }[] }).options[0].id);
  s().openMap();
  expect(s()).toMatchObject({ mode: 'talk', progress: before });
  s().openBriefing(SITUATION);
  s().start();
  expect(s().rounds.length).toBeGreaterThanOrEqual(10);
});
