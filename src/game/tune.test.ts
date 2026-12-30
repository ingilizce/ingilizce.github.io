import { describe, expect, it, test } from 'vitest';
import tuneJson from '../content/scenes/tune.json';
import { askEvent, askScenes } from './ask';
import { findSituation } from './content';
import { planExtra } from './extra';
import { seeded, waysToSay } from './fixture';
import { address, MAX_NAME } from './name';
import { emptyProgress, recordEvent } from './progress';
import { listeningOf } from './room';
import { chosenIn, describeFace, faceFor, landingOf, makeTune, modelFor, piecesOf, planTune, sentenceOf, trying, tuneEvent, tuneLines, tuneScenes, verdictOnTune } from './tune';
import { tuneSchema, type Landing } from './tuneSchema';
import type { Progress, TuneRound } from './types';

const { scenes } = tuneSchema.parse(tuneJson);
const situations = ['meeting-disagree', 'greetings', 'small-talk'].map((id) => findSituation(id)!);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectUnique = (values: unknown[]) => expect(values).toEqual([...new Set(values)]);
const roundOf = (id: string) => makeTune(scenes.find((scene) => scene.id === id)!);

describe('content', () => {
  it('has two scenes for each situation, with two people, and everybody twice', () => {
    for (const { id } of situations) {
      const listeners = tuneScenes(id).map((scene) => scene.listener);
      expect(listeners).toHaveLength(2);
      expectUnique(listeners);
    }
    for (const { id } of situations[0].cast) {
      expect(scenes.filter((scene) => scene.listener === id)).toHaveLength(2);
      expect(listeningOf(id)).toBeDefined();
    }
    expectUnique(scenes.map((scene) => scene.id));
  });

  it('needs few voices', () => {
    const said = scenes.flatMap(({ line, lands, outcomes }) => [line.say.en, ...lands.map((one) => one.say), ...Object.values(outcomes).map((one) => one.say.en)]);
    expectUnique(said);
    expect(new Set(said.flatMap((text) => [text, address(text, '')])).size).toBeLessThanOrEqual(100);
  });

  // Rules cannot tell whether a sentence is good English. After a change, read the list again, then update it with `vitest -u`.
  it('has been read, every combination of it', async () => {
    const list = scenes.map((scene) => {
      const round = makeTune(scene);
      return [`# ${scene.id}`, ...waysToSay(round).map((on) => `${landingOf(round, on).padEnd(8)}${sentenceOf(round, on)}`)].join('\n');
    });
    await expect(`${list.join('\n\n')}\n`).toMatchFileSnapshot('./tune.sentences.txt');
  });
});

describe.each(scenes)('$id', (scene) => {
  const round = makeTune(scene);
  const pieces = piecesOf(round);
  const ways = waysToSay(round).map((on) => ({ on, text: sentenceOf(round, on), landing: landingOf(round, on), face: faceFor(round, on) }));

  it('reads as a sentence in every combination', () => {
    expectUnique(ways.map((way) => way.text));
    for (const { text } of ways) {
      expect(text.length).toBeLessThanOrEqual(90);
      expect(text).toMatch(/^[A-Z]/);
      expect(text).toMatch(/[.?]$/);
      // One space between words, none before a comma, and a capital after every full stop.
      expect(text).not.toMatch(/\s[.,:?]|\s\s|[.,:?]{2}|[.,:?][^\s]|[.?] [a-z]/);
      expect(text).not.toMatch(/\ba [aeiou]|\ban [^aeiou]/i);
      expect(text).not.toMatch(/\b(\w+) \1\b/i);
    }
  });

  it('has a few pieces, and one of them fits badly', () => {
    expect(pieces.length).toBeGreaterThanOrEqual(4);
    expect(pieces.length).toBeLessThanOrEqual(5);
    expectUnique(pieces.map((piece) => piece.id));
    expect(pieces.filter((piece) => piece.kind === 'spoiler')).toHaveLength(1);
  });

  it('lands well neither plain nor with everything on, and the listed sentences are all that do', () => {
    expect(ways[0].landing).not.toBe('lands');
    expect(ways.at(-1)!.landing).not.toBe('lands');
    expect([...round.lands].sort()).toEqual(ways.filter((way) => way.landing === 'lands').map((way) => way.text).sort());
  });

  it('cannot be solved by the face alone', () => {
    const calm = ways.filter((way) => way.face === 'listening');
    expect(round.lands.length / calm.length).toBeLessThan(0.6);
    expect(new Set(ways.map((way) => way.face)).size).toBeGreaterThanOrEqual(2);
  });

  it('has an answer for all that can happen, and for nothing else', () => {
    expect(Object.keys(scene.outcomes).sort()).toEqual([...new Set(ways.map((way) => way.landing))].sort());
    const cues = findSituation(scene.situation)!.phrases.flatMap((p) => p.cues.map((cue) => cue.line.en));
    expect(cues).not.toContain(scene.line.say.en);
    for (const text of Object.values(scene.line.say)) expect(lengthOf(text)).toBeLessThanOrEqual(90);
    for (const { say, why } of Object.values(scene.outcomes)) {
      for (const text of Object.values(say)) expect(lengthOf(text)).toBeLessThanOrEqual(75);
      // A sentence that lands badly is still good English.
      expect(`${why.en} ${why.tr}`).not.toMatch(/\bwrong\b|incorrect|yanlış/i);
    }
  });
});

test('the pieces stand in their places, however they were switched on', () => {
  const round = roundOf('comedy-tonight');
  expect(sentenceOf(round, [])).toBe("I can't come tonight.");
  expect(sentenceOf(round, ['next', 'anyway', 'love'])).toBe("I'd love to, but I can't come tonight anyway. When's the next one?");
  expect(chosenIn(round, ['next', 'love']).map((piece) => piece.id)).toEqual(['love', 'next']);
  expect(sentenceOf(roundOf('brake-in-your-hand'), ['stop'])).toBe("Stop. There's a problem with the brake.");
  expect(sentenceOf(roundOf('contract-zero'), ['zero'])).toBe("There's one mistake: a zero is missing.");
});

test('the face knows only the tone; the rest shows when you say it', () => {
  const round = roundOf('slogan-too-long');
  const look = (...on: string[]) => [faceFor(round, on), landingOf(round, on)];
  expect(look()).toEqual(['hurt', 'hard']);
  expect(look('idea', 'bit')).toEqual(['listening', 'lands']);
  expect(look('idea', 'bit', 'again')).toEqual(['listening', 'spoilt']);
  expect(look('bit')).toEqual(['listening', 'missing']);
  expect(look('idea', 'wonder', 'bit', 'up')).toEqual(['lost', 'soft']);
  // Nobody minds a hard word when the brake has come off.
  const brake = roundOf('brake-in-your-hand');
  expect([faceFor(brake, []), faceFor(brake, ['stop', 'serious'])]).toEqual(['lost', 'listening']);
});

test('the verdict names the listener, or the moment if that counts more', () => {
  const said = (id: string, on: string[], name: string) => verdictOnTune(roundOf(id), on, name).en;
  expect(said('slogan-too-long', [], 'Maya')).toBe('Too hard for Maya');
  expect(said('slogan-too-long', ['idea'], 'Maya')).toBe('Just right for Maya');
  expect(said('slogan-too-long', ['bit'], 'Maya')).toBe('Something is missing for Maya');
  expect(said('slogan-too-long', ['idea', 'again'], 'Maya')).toBe('One piece doesn’t fit here');
  expect(said('brake-in-your-hand', [], 'Victor')).toBe('Too soft for this moment');
  expectUnique((['hurt', 'listening', 'lost'] as const).map((face) => describeFace(face, 'Maya').en));
});

test('the sentence worth keeping is shown, and another one if you said it yourself', () => {
  const round = roundOf('on-your-foot');
  expect(modelFor(round, "You're on my foot.")).toBe(round.lands[0]);
  expect(modelFor(round, round.lands[0])).toBe(round.lands[1]);
});

test('what may be said next: the best sentence first, every reaction, and never one that does not land', () => {
  const round = roundOf('contract-zero');
  const lines = tuneLines(round);
  expect(lines[0]).toEqual({ text: round.lands[0], voice: 'you' });
  expect(lines.filter((line) => line.voice === 'you').map((line) => line.text)).toEqual(round.lands);
  expect(lines.filter((line) => line.voice === 'helen').map((line) => line.text).sort()).toEqual(Object.values(round.outcomes).map((one) => one.say.en).sort());
});

test('a face shows only while you try', () => {
  const round = roundOf('leaves-on-the-oak');
  const state = { screen: 'meeting' as const, rounds: [round], index: 0, feedback: null, pieces: [] };
  expect(trying(state)).toEqual({ who: 'helen', face: 'hurt' });
  expect(trying({ ...state, screen: 'result' })).toBeNull();
  expect(trying({ ...state, feedback: { correct: true, answer: '', phraseId: null, why: { en: '', tr: '' }, reaction: null } })).toBeNull();
});

test('scenes take turns: new ones first, then the one played least, then the one played longest ago', () => {
  const [a, b] = tuneScenes('greetings').map((scene) => tuneEvent(scene.id));
  const next = (progress: Progress, seed = 1) => planTune('greetings', progress, seeded(seed))!.id;
  expect(new Set(Array.from({ length: 30 }, (_, seed) => next(emptyProgress(), seed)))).toEqual(new Set([a, b]));
  const once = recordEvent(emptyProgress(), a, 'hard', 100);
  expect(next(once)).toBe(b);
  const both = recordEvent(once, b, 'lands', 200);
  expect(next(both)).toBe(a);
  expect(next(recordEvent(both, a, 'lands', 300))).toBe(b);
  expect(planTune('elsewhere', emptyProgress(), seeded(1))).toBeNull();
});

test('asking and tuning take turns for the one extra round, in each situation', () => {
  const next = (progress: Progress, seed = 1, situation = 'greetings') => planExtra(situation, progress, seeded(seed))!;
  expect(new Set(Array.from({ length: 30 }, (_, seed) => next(emptyProgress(), seed).kind))).toEqual(new Set(['ask', 'tune']));
  let progress = recordEvent(emptyProgress(), askEvent(askScenes('greetings')[0].id), 'poor', 100);
  const played: string[] = [];
  for (let meeting = 1; meeting <= 8; meeting++) {
    const round = next(progress, meeting) as TuneRound;
    played.push(round.id);
    progress = recordEvent(progress, round.id, 'lands', 100 + meeting);
  }
  expect(played.map((id) => id.split('-')[0])).toEqual(['tune', 'ask', 'tune', 'ask', 'tune', 'ask', 'tune', 'ask']);
  // All four scenes come before one comes twice.
  expect(new Set(played.slice(0, 3)).size).toBe(3);
  expect(played.slice(4)).toEqual(played.slice(0, 4));
  // Another situation has turns of its own.
  expect(new Set(Array.from({ length: 30 }, (_, seed) => next(progress, seed, 'small-talk').kind))).toEqual(new Set(['ask', 'tune']));
  expect(planExtra('elsewhere', emptyProgress(), seeded(1))).toBeNull();
});

test('every landing has a verdict', () => {
  const seen = new Set<Landing>();
  for (const scene of scenes) {
    const round = makeTune(scene);
    for (const on of waysToSay(round)) {
      seen.add(landingOf(round, on));
      expect(verdictOnTune(round, on, 'Maya').tr).toBeTruthy();
    }
  }
  expect(seen).toEqual(new Set(['lands', 'hard', 'soft', 'spoilt', 'missing']));
});
