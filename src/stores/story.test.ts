import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seeded } from '../game/fixture';
import { roundCount } from '../game/story';
import type { Round } from '../game/types';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const ID = 'meeting-disagree';
const s = () => useGame.getState();
const round = () => s().rounds[s().index] as Extract<Round, { kind: 'reply' }>;
type Answer = (options: ReturnType<typeof round>['options']) => ReturnType<typeof round>['options'][number];
const best: Answer = (options) => options.find((o) => o.correct && !o.isCostly)!;
const costly: Answer = (options) => options.find((o) => o.isCostly) ?? best(options);
const poor: Answer = (options) => options.find((o) => !o.correct)!;
const blunt: Answer = (options) => options.find((o) => o.trap === 'too-blunt') ?? poor(options);

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.spyOn(Math, 'random').mockImplementation(seeded(1));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function begin() {
  s().openBriefing(ID, 'story');
  s().start();
}
function play(pick: Answer) {
  begin();
  while (s().screen === 'meeting') {
    if (s().index > 10) throw new Error('the meeting does not end');
    s().choose(pick(round().options).id);
    s().next();
  }
}

test('one turn at a time: the next one is added when you have answered', () => {
  begin();
  expect(s().rounds).toHaveLength(1);
  expect(s().utterance).toMatchObject({ text: round().line.en, voice: 'maya' });
  s().choose(best(round().options).id);
  expect(s().rounds).toHaveLength(2);
  expect(s().index).toBe(0);
  s().next();
  expect(s()).toMatchObject({ index: 1, feedback: null });
  expect(s().utterance).toMatchObject({ text: round().line.en, voice: 'victor' });
});

test('the bar never shows fewer turns than are left, and ends full', () => {
  for (const pick of [best, costly, poor]) {
    begin();
    let shown = roundCount(s());
    while (s().screen === 'meeting') {
      const count = roundCount(s());
      expect(count).toBeGreaterThanOrEqual(s().index + 1);
      expect(count).toBeLessThanOrEqual(shown);
      shown = count;
      s().choose(pick(round().options).id);
      expect(roundCount(s())).toBe(count);
      s().next();
    }
    expect(shown).toBe(s().rounds.length);
  }
});

test('good answers: on time, everybody with you, and every phrase counts for practice', () => {
  play(best);
  expect(s()).toMatchObject({ ending: 'great', missed: [], tale: { ending: 'on-time' } });
  expect(s().tale!.used).toHaveLength(6);
  for (const id of s().tale!.used) expect(s().progress.phrases[id]).toMatchObject({ box: 1, seen: 1, missed: 0 });
});

test('a costly answer works, is said in your voice, and says nothing about the phrase', () => {
  begin();
  s().choose(best(round().options).id);
  s().next();
  const option = costly(round().options);
  const phrases = s().progress.phrases;
  s().choose(option.id);
  expect(s().feedback).toMatchObject({ correct: true, answer: option.text, phraseId: round().phraseId });
  expect(s().utterance).toMatchObject({ text: option.text, voice: 'you' });
  expect(s().progress.phrases).toEqual(phrases);
  expect(s().missed).toEqual([]);
  expect(s().tale!.facts.date).toBe('show');
});

test('a poor answer is a miss: you hear the phrase you needed, and it does not come back in the story', () => {
  begin();
  const { phraseId } = round();
  s().choose(blunt(round().options).id);
  expect(s().feedback).toMatchObject({ correct: false, phraseId });
  expect(s().utterance).toMatchObject({ text: "I see your point, but I'm worried about the timing.", voice: 'you' });
  expect(s().progress.phrases[phraseId]).toMatchObject({ box: 0, missed: 1 });
  expect(s().moods).toEqual({ maya: -1, victor: 0, helen: 0 });
  expect(s().rounds.some((r) => r.isReturn)).toBe(false);
});

test('the result is kept apart from the practice of the same situation', () => {
  play(blunt);
  expect(s()).toMatchObject({ ending: 'bad', tale: { ending: 'cancelled' } });
  expect(s().progress.diary).toEqual({ 'story-launch': { times: 1, last: 'cancelled', at: expect.any(Number) } });
  expect(s().progress.situations).toEqual({});

  // "Try another way" stays in the story.
  s().start();
  expect(s()).toMatchObject({ screen: 'meeting', ending: null, missed: [], tale: { ending: null, used: [] } });
  expect(s().rounds).toHaveLength(1);
  s().openMap();
  play(best);
  expect(s().progress.diary['story-launch']).toMatchObject({ times: 2, last: 'on-time' });
});

test('practice after a story is practice again, and leaving halfway writes nothing down', () => {
  begin();
  s().choose(best(round().options).id);
  s().openMap();
  expect(s().progress.diary).toEqual({});
  s().openBriefing(ID);
  s().start();
  expect(s().tale).toBeNull();
  expect(s().rounds.length).toBeGreaterThanOrEqual(10);
  expect(roundCount(s())).toBe(s().rounds.length);
});

test('a situation without a story is practised as usual', () => {
  s().openBriefing('greetings', 'story');
  s().start();
  expect(s().tale).toBeNull();
  expect(s().rounds.length).toBeGreaterThanOrEqual(10);
});

test('whatever may be said next is prepared, the best answer first', () => {
  for (const pick of [best, costly, poor]) {
    begin();
    while (s().screen === 'meeting') {
      const before = upcoming(s()).map((line) => line.text);
      expect(new Set(before).size).toBe(before.length);
      expect(before[0]).toBe(best(round().options).text);
      s().choose(pick(round().options).id);
      expect(before).toContain(s().feedback!.reaction!.line.en);
      expect(before).toContain(s().utterance!.text);
      const next = s().rounds[s().index + 1];
      if (next) {
        expect(before).toContain(next.line.en);
        expect(upcoming(s())).toEqual([{ text: next.line.en, voice: s().situation!.cast.find((c) => c.id === next.speaker)!.voice }]);
      }
      s().next();
    }
  }
});
