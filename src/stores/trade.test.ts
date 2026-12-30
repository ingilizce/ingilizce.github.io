import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { seeded } from '../game/fixture';
import { lastAnswer, partsOf } from '../game/repair';
import { beginTrade, findTrade } from '../game/trade';
import { moodOf, partner } from '../scenes/director';
import { upcoming } from '../voice/upcoming';
import { useGame } from './game';

const ID = 'meeting-disagree';
const scene = findTrade(ID)!;
const s = () => useGame.getState();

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
  s().openBriefing(id, 'trade');
  s().start();
}
/** Chooses one after the other, with "Next" after every answer. */
const play = (...ids: string[]) => {
  for (const id of ids) {
    s().choose(id);
    if (s().feedback) s().next();
  }
};
const WIN = ['other', 'ask-victor', 'good', 'ask-helen', 'good', 'open', 'offer-victor', 'demo', 'if', 'offer-helen', 'bill', 'if'];

test('it starts with one no, then the other, and no round for you', () => {
  begin();
  expect(s()).toMatchObject({ screen: 'meeting', rounds: [], tale: null, floor: null, trade: { step: 'hear' } });
  expect(s().utterance).toMatchObject({ text: scene.people[0].position.say.en, voice: 'victor' });
  expect(partner(s())).toBe('middle');
  s().choose('other');
  expect(s().utterance).toMatchObject({ text: scene.people[1].position.say.en, voice: 'helen' });
  expect(partner(s())).toBe('right');
});

test('turning to somebody says nothing, and the camera follows', () => {
  begin();
  play('other');
  const line = s().utterance;
  s().choose('ask-victor');
  expect(s().utterance).toBe(line);
  expect(partner(s())).toBe('middle');
  s().choose('back');
  expect(s()).toMatchObject({ utterance: line, trade: { step: 'choose', turns: 0 }, feedback: null });
});

test('a good question is heard, then their answer, and it warms them', () => {
  begin();
  play('other', 'ask-victor');
  const before = s();
  s().choose('good');
  expect(partsOf(s(), before).map(({ voice }) => voice)).toEqual(['you', 'victor']);
  expect(s().moods).toMatchObject({ victor: 1, helen: 0 });
  expect(moodOf(s(), 'middle').mood).toBe(1);
  const mine = s().utterance;
  s().next();
  expect(s()).toMatchObject({ feedback: null, trade: { step: 'choose', known: { victor: 1 } } });
  expect(s().utterance).toBe(mine);
  s().repeat();
  expect(s().utterance).toMatchObject({ text: scene.people[0].layers[0].good.reaction.say.en, voice: 'victor' });
});

test('after a mistake only they are heard', () => {
  begin();
  play('other', 'ask-victor');
  const before = s();
  s().choose('bad-0-0');
  const { line } = lastAnswer(s())!.reaction!;
  expect(partsOf(s(), before)).toEqual([expect.objectContaining({ text: line.en, voice: 'victor' })]);
  expect(s().progress.phrases).toEqual({});
});

test('the whole way: both agree, you keep something, and the diary knows', () => {
  begin();
  play(...WIN);
  expect(s().trade).toMatchObject({ step: 'close', agreed: ['victor', 'helen'] });
  play('sum-up');
  expect(s()).toMatchObject({ screen: 'result', ending: 'great', missed: [], utterance: null, trade: { ending: 'kept', used: ['afraid-that-wont-work'] } });
  expect(s().progress.diary).toEqual({ 'trade-second-rope': { times: 1, last: 'kept', at: expect.any(Number) } });
  expect(s().progress.phrases['afraid-that-wont-work']).toMatchObject({ box: 1, seen: 1, missed: 0 });
  expect(s().progress.situations).toEqual({});
  // Playing it once more starts from the beginning.
  s().start();
  expect(s().trade).toEqual(beginTrade(scene));
});

test('a demand is spoken, and snapping at it is a miss for the phrase', () => {
  begin();
  play('other', 'ask-victor', 'good', 'ask-helen', 'good');
  expect(s().utterance).toMatchObject({ text: scene.push.ask.say.en, voice: 'victor' });
  s().choose('slam');
  expect(s().missed).toEqual(['afraid-that-wont-work']);
  expect(s().progress.phrases['afraid-that-wont-work']).toMatchObject({ box: 0, missed: 1 });
});

test('whoever has had enough is out, and with both of them it is over', () => {
  begin();
  play('other', 'ask-victor', 'bad-0-0', 'ask-victor', 'bad-0-1');
  expect(s()).toMatchObject({ moods: { victor: -2 }, trade: { left: ['victor'], step: 'choose' } });
  s().choose('ask-victor');
  expect(s().trade).toMatchObject({ step: 'choose', who: null });
  play('ask-helen', 'bad-0-0', 'ask-helen', 'bad-0-1');
  expect(s()).toMatchObject({ screen: 'result', ending: 'bad', trade: { ending: 'none' } });
  expect(s().progress.diary['trade-second-rope'].last).toBe('none');
});

test('only what is offered can be chosen, and only when it is', () => {
  begin();
  s().next();
  for (const id of ['good', 'close', 'ask-victor', 'back', 'keep']) s().choose(id);
  expect(s().trade).toEqual(beginTrade(scene));
  play('other');
  for (const id of ['close', 'good', 'offer-maya', 'demo']) s().choose(id);
  expect(s()).toMatchObject({ feedback: null, trade: { step: 'choose', turns: 0 } });
  s().choose('ask-victor');
  s().choose('good');
  const { trade } = s();
  s().choose('bad-0-0');
  expect(s().trade).toBe(trade);
});

test('the next game is an ordinary one again, and leaving halfway writes nothing down', () => {
  begin();
  play('other');
  s().openMap();
  expect(s().progress.diary).toEqual({});
  s().openBriefing(ID);
  s().start();
  expect(s().trade).toBeNull();
  expect(s().rounds.length).toBeGreaterThanOrEqual(10);
  s().openMap();
  s().openBriefing(ID, 'floor');
  s().start();
  expect(s()).toMatchObject({ trade: null, floor: { line: 0 } });
});

test('what comes next is prepared while the last answer is heard', () => {
  begin();
  const texts = () => upcoming(s()).map(({ text }) => text);
  let ahead = texts();
  for (const id of [...WIN, 'sum-up']) {
    const before = s();
    s().choose(id);
    if (s().utterance !== before.utterance) {
      for (const { text } of partsOf(s(), before)) expect(ahead).toContain(text);
      ahead = texts();
    }
    if (!s().feedback) continue;
    const { utterance } = s();
    s().next();
    if (s().utterance && s().utterance !== utterance) {
      expect(ahead).toContain(s().utterance!.text);
      ahead = texts();
    }
  }
  expect(s().screen).toBe('result');
  expect(ahead).toEqual([]);
});
