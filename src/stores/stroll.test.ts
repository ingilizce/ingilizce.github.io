import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Stroll from '../components/Stroll';
import { folk } from '../game/content';
import { messages } from '../game/messages';
import { NOT_NOW, STROLLS, chosenIn, findStroll, phraseIn, repliesTo, strollEvent, strolls, wordsOf, type Kind } from '../game/stroll';
import { useErrands } from './errands';
import { useGame } from './game';
import { useGossip } from './gossip';
import { useMenu } from './menu';
import { useMessages } from './messages';
import { usePromises } from './promises';
import { useSpoken } from './spoken';
import { companion, strollFor, strollPartner, strollSpeech, useStroll } from './stroll';
import { useWords } from './words';
import { useWorld } from './world';

const HOUR = 3_600_000;
const NOW = 1_000 * 24 * HOUR;
const [greta] = strolls;
const s = () => useStroll.getState();
const talk = () => s().now!.talk!;
const world = () => useWorld.getState();
const game = () => useGame.getState();
const said = () => useSpoken.getState().parts;
const diary = () => game().progress.diary;
const html = (inMenu = false) => renderToStaticMarkup(createElement(Stroll, { now: s().now!, inMenu }));
/** Has talked to everybody this often, a day ago. */
const meet = (times: number) =>
  useGame.setState({ progress: { ...game().progress, diary: Object.fromEntries(folk.map(({ id }) => [`met-${id}`, { times, last: 'talk', at: NOW - 24 * HOUR }])) } });
/** On the way, the first press only walks on. */
const next = () => {
  world().act();
  world().act();
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  s().leave();
  for (const store of [useGame, useWords, useWorld, useErrands, usePromises, useGossip, useMessages, useSpoken, useMenu]) (store as typeof useWords).setState(store.getInitialState() as never, true);
  world().enter();
  meet(5);
  // Nobody has a message, because that would come first.
  useMessages.setState({ away: messages.map(({ id }) => id) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function ask(who = greta.who) {
  world().setNear(who);
  // They may have news first.
  for (let i = 0; i < 9 && !s().now; i++) world().act();
}

describe('in the forest', () => {
  it('goes from the question to the goodbye with one key and your replies', () => {
    ask();
    expect(world().talk).toBeNull();
    expect(s().now).toMatchObject({ id: greta.id, talk: null, isThere: true });
    expect(strollSpeech()).toEqual({ who: greta.who, text: greta.ask.say.en });
    expect([companion(), strollPartner()]).toEqual([null, greta.who]);
    world().act();
    expect(talk().step).toBe('starting');
    expect(s().now!.isMoving).toBe(true);
    expect([companion(), strollPartner(), strollSpeech()]).toEqual([greta.who, null, null]);
    // The way brings the first line, or a second press.
    s().speak();
    for (let turn = 0; turn < 4; turn++) {
      expect(talk().step).toBe('asked');
      expect([...s().now!.options].sort()).toEqual(['dull', 'good', 'much']);
      world().act();
      expect(talk().step).toBe('asked');
      const { good } = repliesTo(talk());
      s().answer('good');
      expect(said().map(({ text }) => text)).toEqual([wordsOf(good), good.reaction.say.en]);
      expect(diary()[STROLLS]).toBeUndefined();
      next();
    }
    expect(talk()).toMatchObject({ step: 'leaving', isEarly: false });
    s().answer('good');
    expect(talk().step).toBe('parted');
    expect(strollPartner()).toBe(greta.who);
    expect(said().at(-1)!.text).toBe(greta.bye.close.say.en);
    expect(diary()[strollEvent(greta.id)]).toEqual({ times: 1, last: 'close', at: NOW });
    expect(diary()[STROLLS]).toMatchObject({ last: 'close' });
    world().act();
    expect([s().now, companion()]).toEqual([null, null]);
    // One walk is enough for today.
    expect(strollFor(greta.who)).toBeNull();
  });

  it('counts a phrase only when you have said it', () => {
    const isUsed = (kind: Kind) => {
      meet(5);
      ask();
      s().accept();
      s().speak();
      let used = 0;
      while (talk().step === 'asked') {
        const phrase = phraseIn(repliesTo(talk())[kind]);
        const before = phrase ? (game().progress.phrases[phrase]?.seen ?? 0) : 0;
        s().answer(kind);
        if (phrase) used += (game().progress.phrases[phrase]?.seen ?? 0) - before;
        next();
      }
      s().leave();
      return used;
    };
    expect(isUsed('dull')).toBe(0);
    expect(Object.keys(game().progress.phrases)).toEqual([]);
    expect(isUsed('good')).toBeGreaterThan(0);
  });

  it('lets you go early, with a goodbye', () => {
    ask();
    s().accept();
    s().excuse();
    expect(talk().step).toBe('starting');
    s().speak();
    s().answer('good');
    s().excuse();
    expect(talk()).toMatchObject({ step: 'leaving', isEarly: true });
    s().answer('good');
    expect(diary()[strollEvent(greta.id)].last).toBe('fine');
  });

  it('takes a no, and does not ask again today', () => {
    ask();
    s().decline();
    expect(s().now).toBeNull();
    expect(diary()[STROLLS]).toEqual({ times: 1, last: NOT_NOW, at: NOW });
    expect(folk.map(({ id }) => strollFor(id))).toEqual([null, null, null]);
    vi.setSystemTime(NOW + 13 * HOUR);
    expect(strollFor(greta.who)?.id).toBe(greta.id);
  });

  it('ends without a trace when you walk off, a meeting starts or you open the places', () => {
    const ends = [() => world().setNear(null), () => useGame.setState({ screen: 'briefing' }), () => useMenu.setState({ page: 'places' })];
    for (const end of ends) {
      useGame.setState({ screen: 'map' });
      useMenu.setState({ page: null });
      world().setNear(null);
      ask();
      s().accept();
      s().speak();
      s().answer('good');
      expect(companion()).toBe(greta.who);
      end();
      expect([s().now, companion(), said().length]).toEqual([null, null, 0]);
      expect(diary()[STROLLS]).toBeUndefined();
    }
  });

  it('leaves nothing else to do on the way', () => {
    ask();
    s().accept();
    world().practise();
    expect(useWords.getState().practice).toBeNull();
    next();
    expect(world().talk).toBeNull();
  });

  it('waits while something else waits for you', () => {
    expect(strollFor(greta.who)).not.toBeNull();
    useErrands.setState({ errand: { id: 'longer-lunch', step: 'carried' } as never });
    expect(strollFor(greta.who)).toBeNull();
    useErrands.setState({ errand: null });
    // Somebody else's message is in your hands.
    useErrands.setState({ isFull: true });
    expect(strollFor(greta.who)).toBeNull();
    useErrands.setState({ isFull: false });
    meet(2);
    expect(strollFor(greta.who)).toBeNull();
  });

  it('comes after a message: the neighbour asks for one thing at a time', () => {
    const others = messages.filter(({ from }) => from !== greta.who).map(({ id }) => id);
    useMessages.setState({ away: others });
    expect(strollFor(greta.who)).toBeNull();
    world().setNear(greta.who);
    for (let i = 0; i < 9 && !useMessages.getState().message; i++) world().act();
    expect(useMessages.getState().message?.step).toBe('offered');
    expect(s().now).toBeNull();
    useMessages.getState().drop();
    useMessages.setState({ away: messages.map(({ id }) => id) });
    expect(strollFor(greta.who)).not.toBeNull();
  });
});

describe('from the menu', () => {
  beforeEach(() => useMenu.setState({ page: 'places' }));

  it('is the same talk, told in words, with nobody walking', () => {
    s().offer(greta.who);
    expect(s().now!.isThere).toBe(false);
    s().accept();
    expect(talk().step).toBe('asked');
    expect([companion(), strollPartner(), strollSpeech(), s().act()]).toEqual([null, null, null, false]);
    expect(html(true)).toContain(greta.ways[0].en);
    for (let turn = 0; turn < 4; turn++) {
      s().answer('dull');
      expect(html(true)).toContain(greta.stages.dull[turn].en.replaceAll("'", '&#x27;'));
      s().goOn();
    }
    s().answer('dull');
    expect(diary()[strollEvent(greta.id)].last).toBe('apart');
    s().leave();
    expect(s().now).toBeNull();
  });
});

describe('what you read', () => {
  it('has three replies to choose from, and afterwards why, with what would have kept it alive', () => {
    for (const { id, who } of strolls) {
      ask(who);
      expect(html()).toContain('Walk along');
      s().accept();
      expect(html()).toContain('Go on');
      s().speak();
      expect(html().match(/class="word-choice"/g)).toHaveLength(3);
      s().answer('dull');
      const { good } = repliesTo(talk());
      expect(chosenIn(talk())).toBe('dull');
      expect(html()).toContain('This keeps it alive');
      expect(html()).toContain(wordsOf(good).replaceAll("'", '&#x27;'));
      expect(html()).toContain('I have to go');
      s().goOn();
      expect(html()).not.toContain('This keeps it alive');
      expect(findStroll(id).who).toBe(companion());
      world().setNear(null);
    }
  });
});
