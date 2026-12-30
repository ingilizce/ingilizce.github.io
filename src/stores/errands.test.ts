import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { findErrand, phraseOf } from '../game/errands';
import { folk } from '../game/content';
import { errandSpeech, isFor, useErrands } from './errands';
import { useGame } from './game';
import { useGossip } from './gossip';
import { useMessages } from './messages';
import { useSpoken } from './spoken';
import { useWords } from './words';
import { MEETING, helloLine, useWorld } from './world';

const NOW = 1_000 * 86_400_000;
const e = () => useErrands.getState();
const world = () => useWorld.getState();
const game = () => useGame.getState();
const said = () => useSpoken.getState().parts.map(({ voice }) => voice);
const heard = () => helloLine(world().talk)?.line.en ?? null;
/** Knows these phrases, and has met everybody unless told otherwise. */
function know(phrases: string[], met = folk.map((one) => one.id)) {
  const lastSeen = NOW - 86_400_000;
  useGame.setState({
    progress: {
      ...game().progress,
      phrases: Object.fromEntries(phrases.map((id) => [id, { box: 1, seen: 1, missed: 0, lastSeen }])),
      diary: Object.fromEntries(met.map((id) => [`met-${id}`, { times: 1, last: 'talk', at: lastSeen }])),
    },
  });
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  for (const store of [useGame, useWords, useWorld, useErrands, useMessages, useGossip, useSpoken]) (store as typeof useWords).setState(store.getInitialState() as never, true);
  world().enter();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('from the favour to the thanks: E does everything but the answer', () => {
  know(['mind-if-i-push-back']);
  const { ask, line, reaction, thanks } = findErrand('longer-lunch');
  world().setNear('otto');
  world().act();
  expect(world().talk).toBeNull();
  expect(errandSpeech(e().errand)).toEqual({ who: 'otto', text: ask.say.en });
  expect(said()).toEqual(['otto']);
  world().act();
  expect(e().errand).toMatchObject({ id: 'longer-lunch', step: 'carried' });
  expect(said()).toEqual([]);

  world().setNear(MEETING);
  expect(isFor(e().errand, MEETING)).toBe(true);
  world().act();
  expect(game().screen).toBe('map');
  expect(errandSpeech(e().errand)).toEqual({ who: 'helen', text: line.say.en });
  world().act();
  e().answer('Something else.');
  expect(e().errand!.step).toBe('asked');
  vi.advanceTimersByTime(1000);
  e().answer(phraseOf(findErrand('longer-lunch')).text);
  expect(errandSpeech(e().errand)).toEqual({ who: 'helen', text: reaction.say.en });
  expect(said()).toEqual(['you', 'helen']);
  expect(game().progress.phrases['mind-if-i-push-back']).toMatchObject({ box: 2, seen: 2 });
  expect(game().progress.diary).toMatchObject({ errands: { times: 1, last: 'right' }, 'errand-longer-lunch': { times: 1, last: 'right' } });
  e().answer(e().errand!.options[0]);
  expect(game().progress.diary.errands.times).toBe(1);

  world().act();
  expect(e().errand).toBeNull();
  world().act();
  expect(game().screen).toBe('briefing');
  game().openMap();
  world().setNear('otto');
  world().act();
  expect(heard()).toBe(thanks.right.say.en);
  world().act();
  expect(world().talk).toBeNull();
  expect(e().errand).toBeNull();
  // Nothing more to carry, but there is something to pass on.
  world().act();
  expect(heard()).toBeNull();
  expect(useMessages.getState().message).toMatchObject({ step: 'offered' });
});

test('a wrong answer is explained, counts, and still ends the errand', () => {
  know(['chat-neither-do-i']);
  world().setNear('greta');
  world().act();
  world().act();
  world().setNear('pip');
  world().act();
  const right = phraseOf(findErrand('signatures')).text;
  e().answer(e().errand!.options.find((text) => text !== right)!);
  expect(e().errand!.step).toBe('answered');
  expect(said()).toEqual(['pip', 'you']);
  expect(useSpoken.getState().parts[1].text).toBe(right);
  expect(game().progress.phrases['chat-neither-do-i']).toMatchObject({ box: 0, missed: 1 });
  world().setNear('greta');
  expect(e().errand).toBeNull();
  world().act();
  expect(heard()).toBe(findErrand('signatures').thanks.wrong.say.en);
});

test('walking away in the middle keeps it in your hands', () => {
  know(['chat-neither-do-i']);
  world().setNear('greta');
  world().act();
  world().setNear(null);
  expect(e().errand).toBeNull();
  world().setNear('greta');
  world().act();
  world().act();
  world().setNear('pip');
  world().act();
  world().setNear(null);
  expect(e().errand).toMatchObject({ step: 'carried', options: [] });
  expect(said()).toEqual([]);
  expect(game().progress.phrases['chat-neither-do-i'].seen).toBe(1);
});

test('one at a time; dropped or turned down, it is not asked for again', () => {
  know(['chat-neither-do-i', 'mind-if-i-push-back']);
  e().offer('greta');
  e().offer('otto');
  expect(e().errand!.id).toBe('signatures');
  e().accept();
  world().setNear('otto');
  world().act();
  expect(heard()).toBe(folk.find((one) => one.id === 'otto')!.lines[0].en);
  e().drop();
  e().offer('greta');
  expect(e().errand).toBeNull();
  e().offer('otto');
  e().drop();
  e().offer('otto');
  expect(e().errand).toBeNull();
  expect(game().progress.diary.errands).toBeUndefined();
});

test('at first they introduce themselves, and only then ask', () => {
  know(['chat-neither-do-i'], []);
  const { lines } = folk.find((one) => one.id === 'greta')!;
  world().setNear('greta');
  for (const line of lines) {
    world().act();
    expect(heard()).toBe(line.en);
    expect(helloLine(world().talk)!.isLast).toBe(false);
  }
  world().act();
  expect(e().errand).toMatchObject({ id: 'signatures', step: 'offered' });
});

test('nothing due, nothing asked; the keywords wait while somebody waits for you', () => {
  know([]);
  world().setNear('greta');
  world().act();
  expect(e().errand).toBeNull();
  know(['chat-neither-do-i']);
  game().collectKeyword('verdict');
  world().setNear(null);
  world().setNear('greta');
  world().act();
  world().practise();
  expect(useWords.getState().practice).toBeNull();
  world().act();
  world().practise();
  expect(useWords.getState().practice).not.toBeNull();
});

test('without the forest it works from the list, whoever is near', () => {
  know(['rather-not-commit']);
  useWorld.setState({ mode: 'opening', near: null });
  world().talkTo('pip');
  e().accept();
  e().deliver();
  expect(errandSpeech(e().errand)!.who).toBe('maya');
  e().answer(phraseOf(findErrand('posters')).text);
  e().leave();
  world().talkTo('pip');
  expect(heard()).toBe(findErrand('posters').thanks.right.say.en);
});

test('news is told once, from the first line to the last', () => {
  know([]);
  game().remember('greetings', 'bad');
  world().setNear('greta');
  world().act();
  expect(heard()).toMatch(/flower pot/);
  world().act();
  expect(heard()).toMatch(/water it/);
  expect(helloLine(world().talk)!.isLast).toBe(true);
  world().act();
  expect(world().talk).toBeNull();
  vi.advanceTimersByTime(1000);
  world().act();
  expect(heard()).toMatch(/I'm Greta/);
});

test('a meeting ends what was going on beside the table', () => {
  know(['mind-if-i-push-back']);
  e().offer('otto');
  e().accept();
  e().deliver();
  game().openBriefing('greetings');
  expect(e().errand!.step).toBe('carried');
});
