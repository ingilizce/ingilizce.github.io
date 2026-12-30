import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { findFloor, findOpener } from '../game/floor';
import { seeded } from '../game/fixture';
import { lastAnswer, partsOf } from '../game/repair';
import { roadmap } from '../game/content';
import { moodOf, partner } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const ID = 'meeting-disagree';
const scene = findFloor(ID)!;
const s = () => useGame.getState();
const situations = roadmap.tracks.flatMap((track) => track.stops).flatMap((stop) => (stop.situation ? [stop.situation] : []));

beforeEach(() => {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.spyOn(Math, 'random').mockImplementation(seeded(1));
  useGame.setState(useGame.getInitialState(), true);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function begin(id = ID) {
  // A meeting must be left first.
  s().openMap();
  s().openBriefing(id, 'floor');
  s().start();
}
const listenTo = (line: number) => {
  while (s().floor!.line < line) s().keepListening();
};
const good = `${scene.points.findIndex((point) => !('trap' in point))}`;
const blunt = `${scene.points.findIndex((point) => 'trap' in point && point.trap === 'too-blunt')}`;

test('it starts with the others talking, and no round for you', () => {
  begin();
  expect(s()).toMatchObject({ screen: 'meeting', rounds: [], tale: null, floor: { line: 0, step: 'listen' } });
  expect(s().utterance).toMatchObject({ text: scene.lines[0].say.en, voice: 'maya' });
  expect(partner(s())).toBe('left');
});

test('listening goes on line by line, and says nothing about what you missed', () => {
  begin();
  for (const line of scene.lines.slice(1)) {
    s().keepListening();
    expect(s().utterance).toMatchObject({ text: line.say.en, voice: line.speaker });
    expect(s()).toMatchObject({ screen: 'meeting', feedback: null, moods: { maya: 0, victor: 0, helen: 0 } });
  }
  s().keepListening();
  expect(s()).toMatchObject({ screen: 'result', ending: 'bad', floor: { ending: 'without' }, utterance: null });
  expect(s().progress.diary).toEqual({ 'floor-press-day': { times: 1, last: 'without', at: expect.any(Number) } });
  expect(s().progress.phrases).toEqual({});
  expect(s().progress.situations).toEqual({});
});

test('the right moment and the right words: they change their mind, and the phrases count', () => {
  begin();
  listenTo(1);
  const line = s().utterance;
  s().stepIn();
  // Taking a breath interrupts nobody.
  expect(s().utterance).toBe(line);
  s().choose('push-back');
  expect(s().utterance).toMatchObject({ text: 'Do you mind if I push back on that?', voice: 'you' });
  expect(partsOf(s(), { feedback: null, repair: null }).map(({ voice }) => voice)).toEqual(['you', 'maya']);
  const mine = s().utterance;
  s().next();
  expect(s()).toMatchObject({ feedback: null, floor: { step: 'point' } });
  expect(s().utterance).toBe(mine);
  s().choose(good);
  expect(s().feedback).toMatchObject({ correct: true, reaction: { speaker: 'victor' } });
  expect(partner(s())).toBe('middle');
  s().next();
  expect(s()).toMatchObject({ screen: 'result', ending: 'great', missed: [], floor: { ending: 'changed', used: ['mind-if-i-push-back', 'enough-time-for-testing'] } });
  for (const id of s().floor!.used) expect(s().progress.phrases[id]).toMatchObject({ box: 1, seen: 1, missed: 0 });
  expect(s().progress.diary['floor-press-day'].last).toBe('changed');
});

test('a poor opener: only they are heard, they go on, and you may try again', () => {
  begin();
  listenTo(1);
  s().stepIn();
  const before = s();
  s().choose('small-thing');
  const { line } = s().feedback!.reaction!;
  expect(partsOf(s(), before)).toEqual([expect.objectContaining({ text: line.en, voice: 'maya' })]);
  expect(s().missed).toEqual(['mind-if-i-push-back']);
  expect(s().progress.phrases['mind-if-i-push-back']).toMatchObject({ box: 0, missed: 1 });
  s().next();
  expect(s()).toMatchObject({ screen: 'meeting', feedback: null, floor: { line: 2, step: 'listen' } });
  expect(s().utterance).toMatchObject({ text: scene.lines[2].say.en });
  s().keepListening();
  s().stepIn();
  s().choose('jump-in');
  expect(s().feedback!.correct).toBe(true);
});

test('breaking into a sentence shows in their face, and a good point still counts', () => {
  begin();
  s().stepIn();
  s().choose('jump-in');
  expect(s().moods).toEqual({ maya: -1, victor: 0, helen: 0 });
  expect(moodOf(s(), 'left').mood).toBe(-1);
  expect(s().progress.phrases).toEqual({});
  s().next();
  s().choose(good);
  s().next();
  expect(s()).toMatchObject({ ending: 'great', floor: { ending: 'changed' } });
});

test('after a poor point you hear the one you needed', () => {
  begin();
  listenTo(1);
  s().stepIn();
  s().choose('push-back');
  s().next();
  s().choose(blunt);
  const reply = lastAnswer(s())!.reaction!;
  expect(partsOf(s(), { feedback: null, repair: null }).map(({ text }) => text)).toEqual([reply.line.en, expect.stringContaining('enough time for testing')]);
  expect(s().missed).toEqual(['enough-time-for-testing']);
  s().next();
  expect(s()).toMatchObject({ screen: 'result', ending: 'okay', floor: { ending: 'half' } });
});

test('only what is offered can be chosen, and only when it is', () => {
  begin();
  s().next();
  s().choose('jump-in');
  expect(s().floor).toMatchObject({ line: 0, step: 'listen', tries: [] });
  s().stepIn();
  s().choose('go-back');
  expect(s().feedback).toBeNull();
  s().choose('jump-in');
  s().stepIn();
  s().keepListening();
  s().choose('one-minute');
  expect(s().floor).toMatchObject({ line: 0, tries: [{ line: 0, opener: 'jump-in' }] });
  s().next();
  s().keepListening();
  expect(s().floor).toMatchObject({ line: 0, step: 'point' });
});

test('you can take back a breath, and hear the last line again', () => {
  begin();
  s().stepIn();
  s().repeat();
  expect(s().utterance).toMatchObject({ text: scene.lines[0].say.en });
  s().keepListening();
  expect(s().floor).toMatchObject({ line: 1, step: 'listen', tries: [] });
  s().stepIn();
  s().choose('push-back');
  const { reaction } = s().feedback!;
  s().next();
  s().repeat();
  expect(s().utterance).toMatchObject({ text: reaction!.line.en, voice: reaction!.speaker });
});

test('the next game is an ordinary one again, and leaving halfway writes nothing down', () => {
  begin();
  s().stepIn();
  s().openMap();
  expect(s().progress.diary).toEqual({});
  s().openBriefing(ID);
  s().start();
  expect(s().floor).toBeNull();
  expect(s().rounds.length).toBeGreaterThanOrEqual(10);
  begin();
  expect(s()).toMatchObject({ missed: [], floor: { line: 0, tries: [] } });
});

test('whatever may be said next is prepared, at every step of every scene', () => {
  for (const id of situations) {
    const { lines, points } = findFloor(id)!;
    const texts = () => upcoming(s()).map(({ text }) => text);
    lines.forEach((line, at) => {
      for (const opener of line.openers) {
        begin(id);
        listenTo(at);
        const listening = texts();
        s().stepIn();
        const open = texts();
        expect(new Set(open).size).toBe(open.length);
        s().choose(opener);
        for (const { text } of partsOf(s(), { feedback: null, repair: null })) {
          expect(listening).toContain(text);
          expect(open).toContain(text);
        }
        const ahead = texts();
        s().next();
        if (s().screen === 'result') continue;
        if (s().floor!.step === 'listen') {
          expect('trap' in findOpener(opener) || line.cue === 'closed' || line.cue === 'urgent').toBe(true);
          expect(ahead).toContain(s().utterance!.text);
          continue;
        }
        for (const point of points.keys()) {
          s().choose(`${point}`);
          for (const { text } of partsOf(s(), { feedback: null, repair: null })) expect(ahead).toContain(text);
          expect(texts()).toEqual([]);
          useGame.setState({ feedback: null, floor: { ...s().floor!, point: null } });
        }
      }
    });
  }
});
