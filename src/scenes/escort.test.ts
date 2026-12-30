import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { folk } from '../game/content';
import { messages } from '../game/messages';
import { findStroll, strolls, type Kind } from '../game/stroll';
import { useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { useGossip } from '../stores/gossip';
import { useMenu } from '../stores/menu';
import { useMessages } from '../stores/messages';
import { useSpoken } from '../stores/spoken';
import { companion, isWaiting, useStroll } from '../stores/stroll';
import { useWorld } from '../stores/world';
import { useVoice } from '../stores/voice';
import { STROLL_PACE, THINK_PACE, goHome, walkers } from './beside';
import { createEscort } from './escort';
import { newLive, turnTo } from './live';
import { heightAt, move } from './walk';

const NOW = 1_000 * 86_400_000;
const FRAME = 1 / 60;
const s = () => useStroll.getState();
const animalOf = (who: string) => folk.find(({ id }) => id === who)!.animal;
const nobodySees = () => false;

function begin(id: string) {
  const { who, route } = findStroll(id);
  const live = newLive();
  live.you.at.set(route[0][0], 0, route[0][1]);
  live.you.at.y = heightAt(live.you.at.x, live.you.at.z);
  const escort = createEscort(live);
  const off = useStroll.subscribe(({ now }, before) => escort.change(now, before.now));
  const { at } = live.you;
  /** One frame, as Player.tsx walks: along the path, or where you `steer`. */
  const frame = (steer: number | null = null, sees = nobodySees) => {
    live.now += FRAME;
    live.delta = FRAME;
    if (steer !== null) {
      live.path = [];
      s().steer();
    }
    while (live.path.length && Math.hypot(live.path[0].x - at.x, live.path[0].z - at.z) < 0.22) live.path.shift();
    const goal = steer ?? (live.path.length ? Math.atan2(live.path[0].x - at.x, live.path[0].z - at.z) : null);
    const talk = s().now?.talk;
    const pace = !talk || talk.step === 'parted' ? 2.5 : isWaiting(talk) ? STROLL_PACE : THINK_PACE;
    live.you.speed += ((goal === null ? 0 : pace) - live.you.speed) * (1 - Math.exp(-8 * FRAME));
    if (live.you.speed < 0.02) live.you.speed = 0;
    if (goal !== null) live.you.heading += turnTo(live.you.heading, goal) * (1 - Math.exp(-8 * FRAME));
    if (live.you.speed) move(at, Math.sin(live.you.heading) * live.you.speed * FRAME, Math.cos(live.you.heading) * live.you.speed * FRAME);
    return escort.frame(sees);
  };
  /** Frames until something is so, or a minute has gone. */
  const until = (isSo: () => boolean, steer: number | null = null, sees = nobodySees) => {
    let i = 0;
    while (!isSo() && i++ < 3600) frame(steer, sees);
    expect(isSo()).toBe(true);
    return i * FRAME;
  };
  useWorld.getState().setNear(who);
  // They may have news first.
  for (let i = 0; i < 9 && !s().now; i++) useWorld.getState().act();
  expect(s().now?.id).toBe(id);
  return { live, frame, until, off, who, me: walkers[animalOf(who)] };
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW, toFake: ['Date'] });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  s().leave();
  for (const store of [useGame, useWorld, useErrands, useGossip, useMessages, useSpoken, useMenu]) (store as typeof useMenu).setState(store.getInitialState() as never, true);
  useWorld.getState().enter();
  // Nobody has a message, because that would come first.
  useMessages.setState({ away: messages.map(({ id }) => id) });
  useVoice.setState({ isSpeaking: false });
  const diary = Object.fromEntries(folk.map(({ id }) => [`met-${id}`, { times: 5, last: 'talk', at: NOW - 86_400_000 }]));
  useGame.setState({ progress: { ...useGame.getState().progress, diary } });
  Object.values(walkers).forEach(goHome);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe.each(strolls)('$id', ({ id, turns }) => {
  it.each<[string, Kind]>([['well', 'good'], ['badly', 'much']])('goes %s all the way with nothing but "Go on" and your replies', (_, kind) => {
    const { live, until, off, me, who } = begin(id);
    expect(me.mode).toBe('home');
    s().accept();
    const { at } = live.you;
    const spots: number[] = [];
    for (let turn = 0; turn < turns.length; turn++) {
      until(() => s().now!.talk!.step === 'asked');
      spots.push(at.x, at.z);
      s().answer(kind);
      s().goOn();
    }
    // The goodbye waits until you are there.
    until(() => s().now!.talk!.step === 'leaving');
    const [x, z] = findStroll(id).route.at(-1)!;
    expect(Math.hypot(at.x - x, at.z - z)).toBeLessThan(0.7);
    // They have talked in different places.
    for (let i = 2; i < spots.length; i += 2) expect(Math.hypot(spots[i] - spots[i - 2], spots[i + 1] - spots[i - 1])).toBeGreaterThan(0.8);
    const apart = Math.hypot(me.x - at.x, me.z - at.z);
    if (kind === 'good') expect(apart).toBeLessThan(1.1);
    else expect(apart).toBeGreaterThan(1.1);
    s().answer('good');
    expect(companion()).toBe(who);
    off();
  });

  it('walks home when somebody can see it, and is simply there when nobody can', () => {
    const { until, frame, off, me, live } = begin(id);
    s().accept();
    for (let turn = 0; turn < 2; turn++) {
      until(() => s().now!.talk!.step === 'asked');
      s().answer('good');
      s().goOn();
    }
    s().leave();
    // You stop as well, instead of going on without them.
    expect(live.path).toEqual([]);
    frame(null, () => true);
    expect(me.mode).toBe('back');
    until(() => me.mode === 'home', null, () => true);
    expect(Math.hypot(me.x - me.home.x, me.z - me.home.z)).toBeLessThan(0.16);
    expect(live.company).toBeNull();
    // Unseen and from far away it takes no time at all.
    me.mode = 'back';
    me.x = me.home.x + 1;
    live.you.at.x += 12;
    frame();
    expect(me).toMatchObject({ mode: 'home', ...me.home });
    off();
  });
});

describe('on the way', () => {
  const [{ id, route }] = strolls;
  /** Towards the end of the first part of the way. */
  const ahead = Math.atan2(route[1][0] - route[0][0], route[1][1] - route[0][1]);

  it('waits for as long as you like, and never hurries you', () => {
    const { frame, until, off } = begin(id);
    s().accept();
    until(() => s().now!.talk!.step === 'asked');
    for (let i = 0; i < 60 * 40; i++) frame();
    expect(s().now!.talk!.step).toBe('asked');
    s().answer('dull');
    for (let i = 0; i < 60 * 40; i++) frame();
    expect(s().now!.talk!.step).toBe('answered');
    off();
  });

  it('brings the next line to those who steer, but not before they can have read the last one', () => {
    const { until, off } = begin(id);
    s().accept();
    until(() => s().now!.talk!.step === 'asked', ahead);
    s().answer('good');
    expect(until(() => s().now!.talk!.step === 'asked', ahead)).toBeGreaterThan(3);
    off();
  });

  it('lets a voice finish, but not for ever', () => {
    const { until, off } = begin(id);
    s().accept();
    until(() => s().now!.talk!.step === 'asked');
    s().answer('good');
    useVoice.setState({ isSpeaking: true });
    s().goOn();
    expect(until(() => s().now!.talk!.step === 'asked')).toBeGreaterThan(10);
    off();
  });

  it('stands still while the menu is open', () => {
    const { until, frame, off } = begin(id);
    s().accept();
    until(() => s().now!.talk!.step === 'asked');
    s().answer('good');
    s().goOn();
    useMenu.setState({ page: 'help' as never });
    for (let i = 0; i < 60 * 10; i++) frame();
    expect(s().now!.talk!.step).toBe('answered');
    off();
  });

  it('says so when they wait for you', () => {
    const { until, frame, off, live } = begin(id);
    s().accept();
    until(() => s().now!.talk!.step === 'asked');
    expect(s().now!.isApart).toBe(false);
    live.you.at.x += 6;
    frame();
    expect(s().now!.isApart).toBe(true);
    off();
  });
});
