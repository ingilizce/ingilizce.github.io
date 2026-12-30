import { describe, expect, it, test } from 'vitest';
import askJson from '../content/scenes/ask-first.json';
import { askEvent, askLines, askScenes, howItWent, lessonOf, makeAsk, MAX_QUESTIONS, planAsk, verdictOnAsk } from './ask';
import { askSchema } from './askSchema';
import { findSituation } from './content';
import { addExtra } from './extra';
import { seeded } from './fixture';
import { address, MAX_NAME } from './name';
import { emptyProgress, recordEvent } from './progress';
import { mixRooms, roomsFor } from './room';
import { planMeeting } from './session';
import type { AskQuestion, AskRound, Progress } from './types';

const { scenes } = askSchema.parse(askJson);
const situations = ['meeting-disagree', 'greetings', 'small-talk'].map((id) => findSituation(id)!);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectUnique = (values: unknown[]) => expect(values).toEqual([...new Set(values)]);
const NOW = 1_000 * 86_400_000;

describe('content', () => {
  it('has two scenes for each situation, with two people, and everybody twice', () => {
    for (const { id, cast } of situations) {
      const speakers = askScenes(id).map((scene) => scene.speaker);
      expect(speakers).toHaveLength(2);
      expectUnique(speakers);
      for (const speaker of speakers) expect(cast.map((one) => one.id)).toContain(speaker);
    }
    for (const { id } of situations[0].cast) expect(scenes.filter((scene) => scene.speaker === id)).toHaveLength(2);
    expectUnique(scenes.map((scene) => scene.id));
  });

  it.each(scenes)('$id', ({ situation, line, useful, trap, idle, best, poor }) => {
    const cues = findSituation(situation)!.phrases.flatMap((p) => p.cues.map((cue) => cue.line.en));
    expect(cues).not.toContain(line.say.en);
    const mine = [...useful.map((one) => one.say), trap.text, idle.say, best.say, ...poor.map((one) => one.say)];
    expectUnique(mine);
    for (const text of mine) expect(text.length).toBeLessThanOrEqual(65);
    for (const text of Object.values(line.say)) expect(lengthOf(text)).toBeLessThanOrEqual(90);
    const reactions = [...useful, trap, idle, best, ...poor].map((one) => one.reaction.say);
    expectUnique(reactions.map((say) => say.en));
    for (const { en, tr } of reactions) for (const text of [en, tr]) expect(lengthOf(text)).toBeLessThanOrEqual(75);
    // A promise that does not fit is still good English.
    for (const { why } of [best, ...poor]) expect(`${why.en} ${why.tr}`).not.toMatch(/\bwrong\b|incorrect|yanlış/i);
    // The length gives nothing away.
    const others = poor.map((one) => one.say.length);
    expect(Math.abs(best.say.length - (others[0] + others[1]) / 2)).toBeLessThanOrEqual(15);
  });
});

const round = makeAsk(scenes[0], seeded(1));
const by = (kind: AskQuestion['kind']) => round.questions.filter((question) => question.kind === kind);
const [first, second] = scenes[0].useful.map((one) => round.questions.find((question) => question.said[0] === one.say)!);
const best = scenes[0].best.say;
const [late, vague] = scenes[0].poor.map((one) => one.say);

test('a round has four questions and three commitments, in any order', () => {
  expect([by('useful'), by('trap'), by('idle')].map((all) => all.length)).toEqual([2, 1, 1]);
  expect(round).toMatchObject({ id: askEvent(scenes[0].id), phraseId: null, isReturn: false });
  expect(round.commitments.filter((one) => one.correct).map((one) => one.text)).toEqual([best]);
  expect(round.commitments.filter((one) => !one.correct).map((one) => one.ignores).sort()).toEqual([first, second].map((one) => one.said[0]).sort());
  expectUnique([...round.questions, ...round.commitments].map((one) => one.id));
  const places = Array.from({ length: 40 }, (_, seed) => makeAsk(scenes[0], seeded(seed)).commitments.findIndex((one) => one.correct));
  expect(new Set(places)).toEqual(new Set([0, 1, 2]));
});

test('the verdict, the lesson and the diary know what you had asked', () => {
  const [trap] = by('trap');
  const look = (asked: AskQuestion[], answer: string) => {
    const { questions, isNews } = lessonOf(round, asked, answer);
    return [howItWent(round, asked, answer === best), verdictOnAsk(round, asked, answer).en, questions, isNews];
  };
  expect(look([first, second], best)).toEqual(['informed', 'You asked first, and it paid off', by('useful'), false]);
  expect(look([first, trap], best)).toEqual(['guessed', 'Right, with some luck', [second], true]);
  expect(look([], best)).toEqual(['guessed', 'Right, with some luck', by('useful'), true]);
  expect(look([second], late)).toEqual(['poor', 'You promised too early', [first], true]);
  expect(look([first], late)).toEqual(['poor', 'You already knew better', [first], true]);
  expect(look([first], vague)).toEqual(['poor', 'You promised too early', [second], true]);
});

test('what may be said next: good questions first, never the trap, and in the end only promises', () => {
  const said = (asked: AskQuestion[]) => askLines(round, asked).map((line) => line.text);
  const [trap] = by('trap');
  expect(by('useful').map((one) => one.said[0])).toContain(said([])[0]);
  expect(said([])).not.toContain(trap.said[0]);
  for (const { reaction } of round.questions) expect(said([])).toContain(reaction.line.en);
  expect(said([first])).not.toContain(first.said[0]);
  const last = said([first, trap]);
  expect(last).toHaveLength(6);
  expect(last[0]).toBe(best);
  expect(MAX_QUESTIONS).toBe(2);
});

test('scenes take turns: new ones first, then the one played least, then the one played longest ago', () => {
  const [a, b] = askScenes('greetings').map((scene) => askEvent(scene.id));
  const next = (progress: Progress, seed = 1) => planAsk('greetings', progress, seeded(seed))!.id;
  const firsts = Array.from({ length: 30 }, (_, seed) => next(emptyProgress(), seed));
  expect(new Set(firsts)).toEqual(new Set([a, b]));
  const once = recordEvent(emptyProgress(), a, 'poor', 100);
  expect(next(once)).toBe(b);
  const both = recordEvent(once, b, 'informed', 200);
  expect(next(both)).toBe(a);
  expect(next(recordEvent(both, a, 'informed', 300))).toBe(b);
  expect(planAsk('elsewhere', emptyProgress(), seeded(1))).toBeNull();
});

describe.each(situations)('the extra round in $id', (situation) => {
  it('stands alone: not first, not last, not next to a room, and nothing else moves', () => {
    const places = new Set<number>();
    for (let seed = 0; seed < 200; seed++) {
      const random = seeded(seed);
      const progress = emptyProgress();
      for (const [i, { id }] of situation.phrases.entries()) if (seed % 3 && i % (seed % 5 + 1) === 0) progress.phrases[id] = { box: seed % 6, seen: 3, missed: 1, lastSeen: 0 };
      const plan = mixRooms(planMeeting(situation, progress, NOW, random), roomsFor(situation.id), random);
      const before = structuredClone(plan);
      const rounds = addExtra(plan, planAsk(situation.id, progress, random), random);
      expect(plan).toEqual(before);
      const at = rounds.findIndex((r) => r.kind === 'ask');
      places.add(at);
      expect(rounds.toSpliced(at, 1)).toEqual(plan);
      expect(at).toBeGreaterThan(0);
      expect(at).toBeLessThan(rounds.length - 1);
      expect([rounds[at - 1].kind, rounds[at + 1].kind]).not.toContain('room');
      expectUnique(rounds.map((r) => r.id));
    }
    expect(places.size).toBeGreaterThan(5);
  });
});

test('without an extra round, or a place for it, a meeting stays as it is', () => {
  const plan = planMeeting(situations[0], emptyProgress(), NOW, seeded(1));
  const extra: AskRound = round;
  expect(addExtra(plan, null, seeded(1))).toBe(plan);
  expect(addExtra(plan.slice(0, 1), extra, seeded(1))).toHaveLength(1);
  expect(addExtra([], extra, seeded(1))).toEqual([]);
});
