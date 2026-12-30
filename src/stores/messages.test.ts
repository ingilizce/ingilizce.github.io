import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { folk } from '../game/content';
import { findErrand } from '../game/errands';
import { ARRIVALS, findMessage, heardEvent, messageEvent, originalOf, type Arrival } from '../game/messages';
import { emptyProgress, recordEvent } from '../game/progress';
import { promiseEvent } from '../game/promises';
import type { Mode } from '../game/types';
import { errandPartner } from '../scenes/ErrandMark';
import { offerOf, useErrands } from './errands';
import { useGame } from './game';
import { linesAhead, useGossip } from './gossip';
import { isForHere, messageFeeling, messageFrom, messageLine, sceneLine, useMessages } from './messages';
import { thingFor, usePromises } from './promises';
import { useSpoken } from './spoken';
import { useWords } from './words';
import { MEETING, helloLine, useWorld } from './world';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_000 * DAY;
const CHOIR = 'choir-at-eight';
const m = () => useMessages.getState();
const world = () => useWorld.getState();
const game = () => useGame.getState();
const said = () => useSpoken.getState().parts;
const heard = () => helloLine(world().talk)?.line.en ?? null;
const how = (id: string) => game().progress.diary[messageEvent(id)]?.last;
const write = (event: string, ending: string, ago = 0) => useGame.setState({ progress: recordEvent(game().progress, event, ending, Date.now() - ago) });
const meetAll = () => folk.forEach(({ id }) => write(`met-${id}`, 'talk', DAY));

/** Ends a meeting without playing it. Chance decides whether somebody wants a promise: high means no. */
function end(mode: Mode = 'talk', chance = 0.9) {
  vi.spyOn(Math, 'random').mockReturnValue(chance);
  game().openBriefing('meeting-disagree', mode);
  game().start();
  useGame.setState({ screen: 'result', ending: 'okay' });
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  for (const store of [useGame, useWords, useWorld, useErrands, usePromises, useMessages, useGossip, useSpoken]) (store as typeof useWords).setState(store.getInitialState() as never, true);
  useGame.setState({ progress: emptyProgress() });
  world().enter();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test.each(ARRIVALS)('a new player gets one at the dock, passes it on and hears what came of it: %s', (arrival) => {
  const { message, line, later, to, whole } = findMessage(CHOIR);
  const original = message.map(({ say }) => ({ text: say.en, voice: 'otto' }));
  world().setNear('otto');
  for (const { en } of folk.find(({ id }) => id === 'otto')!.lines) {
    world().act();
    expect(heard()).toBe(en);
  }
  expect(helloLine(world().talk)!.isLast).toBe(false);
  world().act();
  expect(m().message).toMatchObject({ id: CHOIR, step: 'offered' });
  expect(said()).toEqual(original);
  expect(errandPartner('otto')).not.toBeNull();
  world().act();
  expect(m().message!.step).toBe('carried');
  expect(said()).toEqual([]);
  expect(messageLine()).toBeNull();

  world().setNear(null);
  m().again();
  expect(said()).toEqual(original);
  world().setNear(MEETING);
  expect(isForHere(m().message, MEETING)).toBe(true);
  world().act();
  expect(game().screen).toBe('map');
  expect(messageLine()).toEqual({ who: to, say: line.say });
  expect([...m().message!.options].sort()).toEqual([...ARRIVALS].sort());
  expect(messageFeeling(to)).toBeNull();
  // Only an answer goes on.
  world().act();
  expect(m().message!.step).toBe('asked');

  m().answer(arrival);
  expect(how(CHOIR)).toBe(arrival);
  expect(messageFeeling(to)).not.toBeNull();
  const theirs = { text: findMessage(CHOIR)[arrival].reaction.say.en, voice: to };
  expect(said()).toEqual(arrival === 'slip' ? [theirs, { text: whole.say, voice: 'you' }] : [{ text: (findMessage(CHOIR)[arrival] as typeof whole).say, voice: 'you' }, theirs]);
  m().answer(arrival === 'raw' ? 'soft' : 'raw');
  expect(game().progress.diary[messageEvent(CHOIR)].times).toBe(1);
  expect(game().progress.phrases).toEqual({});

  world().act();
  expect(m().message).toBeNull();
  vi.advanceTimersByTime(1000);
  world().setNear('otto');
  expect(linesAhead('otto')).toEqual([later[arrival].say]);
  world().act();
  expect(heard()).toBe(later[arrival].say.en);
  expect(helloLine(world().talk)!.isLast).toBe(true);
  world().act();
  expect(m().message).toBeNull();
  // Now somebody else has one, and only one of them.
  expect(folk.filter(({ id }) => messageFrom(id)).map(({ id }) => id)).toEqual(['greta']);
});

test('walking away in the middle keeps the words with you', () => {
  meetAll();
  world().setNear('otto');
  world().act();
  world().setNear(null);
  expect(m().message).toBeNull();
  expect(messageFrom('otto')!.id).toBe(CHOIR);
  m().offer('otto');
  m().accept();
  world().setNear(MEETING);
  world().act();
  world().setNear(null);
  expect(m().message).toEqual({ id: CHOIR, step: 'carried', options: [], answer: null });
  expect(how(CHOIR)).toBeUndefined();
  world().setNear('pip');
  expect(m().act('pip')).toBe(false);
});

test('turned down or dropped, it is not offered again, and somebody else has one', () => {
  m().offer('otto');
  m().drop();
  expect(messageFrom('otto')).toBeNull();
  expect(messageFrom('greta')).not.toBeNull();
  m().offer('greta');
  m().accept();
  m().drop();
  expect(useErrands.getState().isFull).toBe(false);
  expect(messageFrom('greta')).toBeNull();
  expect(game().progress.diary).toEqual({});
});

test('an errand comes first, and hands hold one thing at a time', () => {
  meetAll();
  const { phrase } = findErrand('longer-lunch');
  useGame.setState({ progress: { ...game().progress, phrases: { [phrase]: { box: 1, seen: 1, missed: 0, lastSeen: NOW - DAY } } } });
  expect(offerOf('otto')).not.toBeNull();
  expect(messageFrom('otto')).toBeNull();
  // Whoever has no errand has the message.
  expect(messageFrom('greta')).not.toBeNull();
  world().talkTo('otto');
  expect(useErrands.getState().errand).not.toBeNull();
  expect(m().message).toBeNull();
  useErrands.getState().accept();
  expect(messageFrom('greta')).toBeNull();
  useErrands.getState().drop();
  expect(messageFrom('greta')).toBeNull();

  m().offer('otto');
  m().accept();
  expect(offerOf('otto')).toBeNull();
  write(promiseEvent('maya-lantern'), 'firm');
  expect(thingFor('otto')).toBeNull();
  usePromises.getState().fetch('maya-lantern');
  expect(usePromises.getState().fetched).toBeNull();
  m().drop();
  usePromises.getState().fetch('maya-lantern');
  expect(usePromises.getState().fetched).not.toBeNull();
  usePromises.getState().leave();
  expect(messageFrom('pip')).toBeNull();
});

test('after a meeting somebody at the table has one, and tells you before a later one what came of it', () => {
  end();
  const scene = m().scene!;
  expect(scene).toMatchObject({ kind: 'ask', answer: null });
  const { from, to, message, later } = findMessage(scene.id);
  m().begin();
  expect(said()).toEqual(message.map(({ say }) => ({ text: say.en, voice: from })));
  expect(sceneLine()).toEqual({ who: from, say: originalOf(findMessage(scene.id)) });
  m().settle('taken');
  expect(m().scene).toMatchObject({ answer: 'taken' });
  m().settle('left');
  expect(m().message).toMatchObject({ id: scene.id, step: 'carried' });
  game().openMap();
  expect(m().scene).toBeNull();
  world().setNear(to);
  world().act();
  m().answer('soft');
  world().act();
  // Not in the forest: the table has to wait for you.
  expect(game().progress.diary).not.toHaveProperty(heardEvent(scene.id));

  game().openBriefing('greetings');
  expect(m().scene).toEqual({ kind: 'report', id: scene.id, how: 'soft' });
  expect(messageFeeling(from)!).toBeLessThan(0);
  m().begin();
  expect(said()).toEqual([{ text: later.soft.say.en, voice: from }]);
  game().openMap();
  vi.advanceTimersByTime(HOUR);
  game().openBriefing('greetings');
  expect(m().scene).toBeNull();
});

test('left at the table, it is not offered again during this visit', () => {
  end();
  const { id } = m().scene!;
  m().settle('left');
  expect(m().message).toBeNull();
  game().openMap();
  end();
  expect(m().scene!.id).not.toBe(id);
});

test('at the table a promise comes first, and dreams, stories and the floor have no messages', () => {
  end('talk', 0.1);
  expect(usePromises.getState().scene).not.toBeNull();
  expect(m().scene).toBeNull();
  useGame.setState({ progress: { ...game().progress, situations: { 'meeting-disagree': { played: 1, best: 'okay' } } } });
  end('dream');
  expect(game().mode).toBe('dream');
  expect(m().scene).toBeNull();
  end('story');
  expect(m().scene).toBeNull();
  end('floor');
  expect(m().scene).toBeNull();
  // The report waits until the promise is settled.
  game().openMap();
  write(messageEvent('boat-in-the-view'), 'whole', DAY);
  write(promiseEvent('maya-lantern'), 'firm', DAY);
  game().openBriefing('greetings');
  expect(usePromises.getState().scene!.kind).toBe('due');
  expect(m().scene).toBeNull();
  usePromises.getState().answer('honest');
  game().openMap();
  game().openBriefing('greetings');
  expect(m().scene).toMatchObject({ kind: 'report', id: 'boat-in-the-view' });
});

test('with full hands nobody at the table gives you a message', () => {
  m().offer('otto');
  m().accept();
  end();
  expect(m().scene).toBeNull();
  expect(m().message!.step).toBe('carried');
  m().drop();
  end();
  // Something from the menu fills them meanwhile.
  m().offer('greta');
  m().accept();
  const { id } = m().message!;
  m().settle('taken');
  expect(m().scene).toMatchObject({ kind: 'ask', answer: null });
  expect(m().message!.id).toBe(id);
});

test('without the forest it works from the list, whoever is near', () => {
  meetAll();
  useWorld.setState({ mode: 'opening', near: null });
  world().talkTo('otto');
  expect(world().talk).toBeNull();
  m().accept();
  m().deliver();
  expect(messageLine()!.who).toBe('maya');
  const arrival: Arrival = 'soft';
  m().answer(arrival);
  m().leave();
  world().talkTo('otto');
  expect(heard()).toBe(findMessage(CHOIR).later.soft.say.en);
});

test('the keywords wait while somebody talks to you about a message', () => {
  meetAll();
  game().collectKeyword('verdict');
  world().setNear('otto');
  world().act();
  world().practise();
  expect(useWords.getState().practice).toBeNull();
  world().act();
  world().practise();
  expect(useWords.getState().practice).not.toBeNull();
});
