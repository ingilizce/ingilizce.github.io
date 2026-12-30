import { describe, expect, it } from 'vitest';
import json from '../content/scenes/floor.json';
import { findSituation, roadmap } from './content';
import { seeded } from './fixture';
import { beginFloor, endingOf, enter, entryOf, findFloor, findOpener, floorEvent, floorGaze, floorLines, floorOptions, goOn, heardIn, isFree, listenOn, makePoint, momentsOf, reasonOf, stepIn, tellFloor, tryOpener } from './floor';
import { floorSchema, type Cue, type FloorScene, type Opener } from './floorSchema';
import { matches } from './judge';
import { address, MAX_NAME } from './name';
import type { Floor, Mood } from './types';

const { openers, people, notes, scenes } = floorSchema.parse(json);
const situations = roadmap.tracks.flatMap((track) => track.stops).flatMap((stop) => (stop.situation ? [stop.situation] : []));
const cast = findSituation(situations[0])!.cast.map((member) => member.id);
const CALM = Object.fromEntries(cast.map((id) => [id, 0 as Mood]));
const random = seeded(1);

const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectShort = (one: { en: string; tr: string }, limit: number) => {
  for (const text of [one.en, one.tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(limit);
};
const isTrap = (one: object) => 'trap' in one;

type Way = { floor: Floor; moods: Record<string, Mood> };
/** Every way through a scene: at each line you listen, or try each opener; with the floor, each point. */
function walk(scene: FloorScene): Way[] {
  const done: Way[] = [];
  const go = (floor: Floor, moods: Way['moods']) => {
    if (floor.ending) return void done.push({ floor, moods });
    if (floor.step === 'listen') {
      go(listenOn(floor), moods);
      return go(stepIn(floor, random), moods);
    }
    for (const id of floor.options) {
      const after = (floor.step === 'open' ? tryOpener : makePoint)(floor, moods, id);
      go(goOn(after.floor, random), after.moods);
    }
  };
  go(beginFloor(scene), CALM);
  return done;
}
const allWays = Object.fromEntries(scenes.map((scene) => [scene.id, walk(scene)]));

describe('the openers', () => {
  it('have unique ids and words, and are all offered somewhere', () => {
    expectUnique(openers.map(({ id }) => id));
    const texts = openers.flatMap((one) => ('text' in one ? [one.text] : one.say ? [one.say] : []));
    texts.forEach((text, i) => texts.slice(i + 1).forEach((other) => expect(matches(text, other)).toBe(false)));
    const offered = scenes.flatMap(({ lines }) => lines.flatMap((line) => line.openers.map((id) => `${id} ${line.cue}`)));
    for (const one of openers) {
      if (isTrap(one)) expect(offered.some((at) => at.startsWith(`${one.id} `)), one.id).toBe(true);
      // Every explanation is needed.
      else for (const cue of Object.keys(one.why)) expect(offered, one.id).toContain(`${one.id} ${cue}`);
    }
  });

  it('have words of their own or a phrase, never neither', () => {
    for (const one of openers) if (!('trap' in one)) expect(one.say ?? one.phrase).toBeDefined();
  });

  it('do what the moment allows', () => {
    const at = (id: string, cue: Cue) => enter(findOpener(id), cue);
    expect(at('jump-in', 'gap')).toEqual({ isIn: true, price: 0 });
    expect(at('jump-in', 'mid')).toEqual({ isIn: true, price: 1 });
    expect(at('jump-in', 'urgent').isIn).toBe(false);
    expect(at('cant-wait', 'urgent')).toEqual({ isIn: true, price: 0 });
    expect(at('cant-wait', 'mid')).toEqual({ isIn: true, price: 1 });
    expect(at('before-we-move-on', 'closing')).toEqual({ isIn: true, price: 0 });
    expect(at('before-we-move-on', 'closed').isIn).toBe(false);
    // Opening a closed subject again costs more than a broken sentence, and shouting always costs something.
    expect(at('go-back', 'closed').price).toBeGreaterThan(at('jump-in', 'mid').price);
    for (const cue of ['mid', 'urgent', 'gap', 'ask', 'closing', 'closed'] as const) {
      expect(at('one-minute', cue)).toMatchObject({ isIn: true });
      expect(at('one-minute', cue).price).toBeGreaterThan(0);
      for (const id of ['never-mind', 'take-a-word', 'listen-me']) expect(at(id, cue)).toEqual({ isIn: false, price: 0 });
    }
  });
});

it('gives every playable situation one scene, with the people at its table', () => {
  expectUnique(scenes.map(({ id }) => id));
  expect(scenes.map(({ situation }) => situation).sort()).toEqual([...situations].sort());
  for (const scene of scenes) {
    expect(findFloor(scene.situation)?.id).toBe(scene.id);
    expect(floorEvent(scene)).toBe(`floor-${scene.id}`);
  }
  expect(findFloor('nowhere')).toBeNull();
  expect(Object.keys(people).sort()).toEqual([...cast].sort());
});

describe.each(scenes)('$id', (scene) => {
  const ways = allWays[scene.id];
  const phrases = findSituation(scene.situation)!.phrases;
  const cues = scene.lines.map(({ cue }) => cue);

  it('is a talk between the others: who speaks, and to whom', () => {
    for (const { speaker, to, cue } of scene.lines) {
      expect(cast).toContain(speaker);
      expect(to).not.toBe(speaker);
      if (cue === 'ask') expect(to).toBe('you');
      else expect(cast).toContain(to);
    }
  });

  it('has bad moments and good ones, then the decision, and only then it is closed', () => {
    expect(cues.filter((cue) => cue === 'mid').length).toBeGreaterThanOrEqual(2);
    expect(cues.filter((cue) => cue === 'gap').length).toBeGreaterThanOrEqual(2);
    expect(cues.slice(-2)).toEqual(['closing', 'closed']);
    expect(cues.slice(0, -2)).not.toContain('closing');
    expect(cues.slice(0, -2)).not.toContain('closed');
  });

  it('offers one good line and two others after every line, and explains it', () => {
    for (const { openers: ids, cue } of scene.lines) {
      expectUnique(ids);
      const offered = ids.map((id) => openers.find((one) => one.id === id)!);
      for (const one of offered) if (!('trap' in one)) expect(one.why[cue], `${one.id} ${cue}`).toBeDefined();
      const best = offered.filter((one) => !isTrap(one) && enter(one, cue).isIn);
      expect(best).toHaveLength(1);
      if (isFree(cue)) expect(enter(best[0], cue).price).toBe(0);
    }
  });

  it('takes its phrases from its own situation, word for word', () => {
    const used: (Opener | FloorScene['points'][number])[] = [...scene.lines.flatMap((line) => line.openers.map(findOpener)), ...scene.points];
    const mine = used.flatMap((one) => ('phrase' in one && one.phrase ? [one] : []));
    expect(mine.length).toBeGreaterThan(0);
    for (const { phrase, say } of mine) {
      const { text } = phrases.find(({ id }) => id === phrase)!;
      if (say) expect(say).toContain(text);
    }
  });

  it('has one good point and two traps', () => {
    expect(scene.points.filter((point) => !isTrap(point))).toHaveLength(1);
    for (const point of scene.points) for (const { who } of 'late' in point ? [point.reaction, point.late] : [point.reaction]) expect(cast).toContain(who);
  });

  it('fits on the screen', () => {
    expectShort(scene.title, 24);
    expectShort(scene.brief, 300);
    expectShort(scene.goal, 150);
    for (const { say, clue } of scene.lines) {
      expectShort(say, 90);
      expectShort(clue, 150);
    }
    for (const point of scene.points) {
      expect('text' in point ? point.text.length : point.say.length).toBeLessThanOrEqual(80);
      expectShort(point.why, 190);
      for (const { say } of 'late' in point ? [point.reaction, point.late] : [point.reaction]) expectShort(say, 80);
    }
    for (const { headline, story } of Object.values(scene.endings)) {
      expectShort(headline, 36);
      expectShort(story, 240);
    }
  });

  it('comes to one of three endings on every way, and each of them can be reached', () => {
    expect(new Set(ways.map(({ floor }) => floor.ending))).toEqual(new Set(['changed', 'half', 'without']));
    for (const { floor, moods } of ways) {
      expect(floor.ending).toBe(endingOf(floor));
      expect(scene.endings[endingOf(floor)]).toBeDefined();
      expect(notes[reasonOf(floor)]).toBeDefined();
      for (const mood of Object.values(moods)) expect(Math.abs(mood)).toBeLessThanOrEqual(2);
      // Once you have the floor there is no second beginning.
      expect(floor.tries.slice(0, -1).every(({ line, opener }) => !enter(findOpener(opener), scene.lines[line].cue).isIn)).toBe(true);
      expect(floor.point === null).toBe(entryOf(floor) === null);
    }
  });

  it('is changed by a good point only, and never from far too late or too rude', () => {
    for (const { floor } of ways) {
      const isGood = floor.point !== null && !isTrap(scene.points[Number(floor.point)]);
      const price = entryOf(floor)?.price ?? 0;
      if (floor.ending === 'changed') expect(isGood && price < 2).toBe(true);
      if (isGood) expect(floor.ending).toBe(price < 2 ? 'changed' : 'half');
      if (floor.point === null) expect(floor.ending).toBe('without');
      if (isGood && scene.lines[floor.line].cue === 'closed') expect(floor.ending).toBe('half');
    }
  });

  it('leaves everybody calm if you only listen, and they decide without you', () => {
    const silent = ways.filter(({ floor }) => floor.tries.length === 0);
    expect(silent).toHaveLength(1);
    expect(silent[0]).toMatchObject({ floor: { ending: 'without', used: [] }, moods: CALM });
    expect(reasonOf(silent[0].floor)).toBe('silent');
  });

  it('shows at the end what was heard, with at least one good moment', () => {
    for (const { floor } of ways) {
      const moments = momentsOf(floor);
      expect(moments.some((one) => one.isFree)).toBe(true);
      expect(moments.length).toBeGreaterThan(floor.line);
      expect(moments.filter((one) => one.tried)).toHaveLength(floor.tries.length);
      if (moments.length > floor.line + 1) expect(moments.findIndex((one) => one.isFree)).toBe(moments.length - 1);
    }
  });
});

it('gives every reason on some way', () => {
  const given = new Set(Object.values(allWays).flatMap((ways) => ways.map(({ floor }) => reasonOf(floor))));
  expect([...given].sort()).toEqual(Object.keys(notes).sort());
  for (const { floor } of allWays['press-day'].slice(0, 5)) for (const text of Object.values(tellFloor(floor))) expect(text).not.toContain('undefined');
});

it('keeps what the people say short', () => {
  for (const { yields, cross, reopens, over, moved } of Object.values(people)) for (const { say } of [yields, cross, reopens, moved, ...over]) expectShort(say, 80);
  for (const one of openers) {
    expect(('text' in one ? one.text : (one.say ?? '')).length).toBeLessThanOrEqual(75);
    for (const why of 'trap' in one ? [one.why] : Object.values(one.why)) expectShort(why, 190);
    if (one.reaction) expectShort(one.reaction.say, 80);
  }
  for (const note of Object.values(notes)) expectShort(note, 150);
});

describe('stepping in', () => {
  const scene = scenes.find(({ id }) => id === 'press-day')!;
  const at = (cue: Cue): Floor => stepIn({ ...beginFloor(scene), line: scene.lines.findIndex((line) => line.cue === cue) }, random);
  const good = scene.points.findIndex((point) => !isTrap(point));

  it('in the middle of a sentence costs the speaker a mood', () => {
    const { moods, feedback, floor } = tryOpener(at('mid'), CALM, 'jump-in');
    expect(moods).toEqual({ ...CALM, maya: -1 });
    expect(feedback).toMatchObject({ correct: false, reaction: { speaker: 'maya', line: people.maya.cross.say } });
    expect(goOn(floor, random).step).toBe('point');
    expect(tryOpener(at('mid'), CALM, 'one-minute').moods).toEqual({ ...CALM, maya: -2 });
  });

  it('at a gap is free, and the phrase counts', () => {
    const { moods, feedback, proof, said, floor } = tryOpener(at('gap'), CALM, 'push-back');
    expect(moods).toEqual(CALM);
    expect(feedback).toMatchObject({ correct: true, phraseId: 'mind-if-i-push-back' });
    expect(said).toBe('Do you mind if I push back on that?');
    expect(proof).toEqual({ phrase: 'mind-if-i-push-back', isKnown: true });
    expect(floor.used).toEqual(['mind-if-i-push-back']);
  });

  it('after the decision is felt by everybody', () => {
    const { moods, proof, floor } = tryOpener(at('closed'), CALM, 'another-look');
    expect(moods).toEqual({ maya: -1, victor: -1, helen: -1 });
    expect(proof).toMatchObject({ isKnown: true });
    const { feedback, moods: after } = makePoint(goOn(floor, random), moods, `${good}`);
    expect('late' in scene.points[good] && scene.points[good].late.say).toEqual(feedback.reaction!.line);
    expect(after).toEqual(moods);
    expect(tryOpener(at('closed'), CALM, 'you-cant').moods).toEqual({ maya: -2, victor: -1, helen: -1 });
  });

  it('with weak words changes nothing: they go on, and there is a next time', () => {
    const { moods, feedback, proof, said, floor } = tryOpener(at('gap'), CALM, 'small-thing');
    expect(moods).toEqual(CALM);
    expect(feedback.correct).toBe(false);
    expect(said).toBeNull();
    // The phrase was there, and it was not taken.
    expect(proof).toEqual({ phrase: 'mind-if-i-push-back', isKnown: false });
    expect(goOn(floor, random)).toMatchObject({ step: 'listen', line: floor.line + 1 });
    // At a moment without a phrase, a trap says nothing about any.
    expect(tryOpener(at('mid'), CALM, 'not-important').proof).toBeNull();
  });

  it('can be taken back', () => {
    const floor = at('gap');
    expect(listenOn(floor)).toMatchObject({ step: 'listen', line: floor.line + 1, tries: [] });
  });
});

it('hears the line, then the word they gave you', () => {
  const scene = scenes[0];
  const start = beginFloor(scene);
  expect(heardIn(start)).toEqual({ speaker: scene.lines[0].speaker, line: scene.lines[0].say });
  for (const { floor } of allWays[scene.id].filter((way) => way.floor.point !== null).slice(0, 200)) {
    const open: Floor = { ...floor, step: 'open', point: null, ending: null, tries: floor.tries.slice(0, -1) };
    const { feedback, floor: after } = tryOpener(open, CALM, floor.tries.at(-1)!.opener);
    expect(heardIn(goOn(after, random))).toEqual(feedback.reaction);
  }
});

it('shuffles the openers and the points', () => {
  const floor = stepIn({ ...beginFloor(scenes[0]), line: 1 }, random);
  const first = new Set(Array.from({ length: 40 }, () => floorOptions(stepIn(floor, random))[0].text));
  expect(first.size).toBe(3);
  expect(floorOptions(floor).map(({ id }) => id).sort()).toEqual([...scenes[0].lines[1].openers].sort());
});

it('looks at whoever speaks, and at you when you step in', () => {
  const [line] = scenes[0].lines;
  const start = beginFloor(scenes[0]);
  for (const id of cast) expect(floorGaze(start, id, false)).toBe(id === line.speaker ? line.to : line.speaker);
  const open = stepIn(start, random);
  for (const id of cast) expect(floorGaze(open, id, false)).toBe('you');
  // They have turned away again.
  const ignored = tryOpener(open, CALM, 'not-important').floor;
  expect(floorGaze(ignored, line.speaker, true)).toBe(line.to);
  const heard = tryOpener(open, CALM, 'jump-in').floor;
  for (const id of cast) expect(floorGaze(heard, id, true)).toBe('you');
});

it('knows what may be said next, the likeliest first', () => {
  const [first, second] = scenes[0].lines;
  const start = beginFloor(scenes[0]);
  expect(floorLines(start, false)[0]).toEqual({ text: second.say.en, voice: second.speaker });
  const open = stepIn(start, random);
  expect(floorLines(open, false).slice(0, 2)).toEqual([
    { text: 'Can I jump in here?', voice: 'you' },
    { text: people[first.speaker].cross.say.en, voice: first.speaker },
  ]);
});
