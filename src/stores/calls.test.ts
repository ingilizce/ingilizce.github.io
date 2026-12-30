import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import Call from '../components/Call';
import { PHONE, RIGHT, callKey, calls, findCall, wordsOf } from '../game/calls';
import { emptyProgress } from '../game/progress';
import { ringing, useCalls } from './calls';
import { useGame } from './game';
import { useMenu } from './menu';
import { useSpoken } from './spoken';
import { useWorld } from './world';

const [call] = calls;
const now = () => useCalls.getState().now!;
const { pickUp, goOn, again, slowly, show, answer, leave } = useCalls.getState();
const said = () => useSpoken.getState().parts.map(({ text }) => text);
/** What useSpeech.ts reports while the voices speak. */
const begin = () => useSpoken.setState({ at: 0 });
const finish = () => useSpoken.setState({ at: null, isOver: true });
const hear = () => {
  begin();
  finish();
};
const mute = () => useSpoken.setState({ canSpeak: false });
const diary = () => useGame.getState().progress.diary;

beforeEach(() => {
  leave();
  useSpoken.setState({ parts: [], next: [], at: null, isOver: false, canSpeak: true });
  useGame.setState({ screen: 'map', situation: null, progress: emptyProgress() });
  useMenu.setState({ page: null });
  useWorld.setState({ mode: 'walking', near: null, talk: null });
});
afterEach(() => void vi.useRealTimers());

describe('by ear', () => {
  it('says the line, and asks only when you have heard it', () => {
    pickUp();
    expect(useSpoken.getState()).toMatchObject({ parts: [{ text: call.say.en, voice: call.who, isFast: true }], next: [{ text: call.careful.say, voice: call.who }] });
    expect(now()).toMatchObject({ step: 'listen', playing: 'fast', isHeard: false, isSilent: false, isKnown: false, shown: [] });
    goOn();
    begin();
    goOn();
    expect(now()).toMatchObject({ step: 'listen', isHeard: true });
    finish();
    expect(now()).toMatchObject({ playing: null, isKnown: true, isSilent: false });
    goOn();
    expect(now().step).toBe('ask');
  });

  it('can be heard as often as you like, also from the open question', () => {
    pickUp();
    hear();
    again();
    expect(now()).toMatchObject({ playing: 'fast', isKnown: true });
    goOn();
    expect(said()).toEqual([]);
    const { options } = now();
    again();
    expect(now()).toMatchObject({ step: 'listen', playing: 'fast', options });
    hear();
    goOn();
    answer(RIGHT);
    again();
    expect(now()).toMatchObject({ step: 'ask', playing: null });
  });

  it('plays both versions at the end', () => {
    pickUp();
    slowly();
    expect(said()).toEqual([call.say.en]);
    hear();
    goOn();
    answer(RIGHT);
    goOn();
    slowly();
    expect(said()).toEqual([call.careful.say]);
    expect(now()).toMatchObject({ step: 'end', playing: 'careful' });
    hear();
    again();
    expect(said()).toEqual([call.say.en]);
    expect(now()).toMatchObject({ step: 'end', playing: 'fast' });
  });

  it('uncovers one word at a time, without a price', () => {
    pickUp();
    show(2);
    show(0);
    show(2);
    show(99);
    expect(now().shown).toEqual([2, 0]);
    hear();
    goOn();
    show(1);
    expect(now().shown).toEqual([2, 0]);
    expect(diary()).toEqual({});
    answer(RIGHT);
    expect(diary()[callKey(call)]).toMatchObject({ times: 1, last: 'understood' });
  });
});

describe('without a sound', () => {
  it('is a puzzle to read, and the question is open at once', () => {
    mute();
    pickUp();
    expect(said()).toEqual([]);
    expect(now()).toMatchObject({ step: 'listen', playing: null, isSilent: true, isKnown: true });
    show(0);
    goOn();
    expect(now().step).toBe('ask');
    again();
    expect(now()).toMatchObject({ step: 'listen', isSilent: true, shown: [0] });
    goOn();
    answer(RIGHT);
    goOn();
    slowly();
    expect(now()).toMatchObject({ step: 'end', playing: null });
  });

  it('turns into one when the sound is switched off, during the line or after it', () => {
    pickUp();
    begin();
    mute();
    expect(now()).toMatchObject({ playing: null, isSilent: true, isKnown: true });
    useSpoken.setState({ canSpeak: true });
    again();
    expect(now()).toMatchObject({ playing: 'fast', isSilent: false });
    hear();
    mute();
    expect(now()).toMatchObject({ step: 'listen', isSilent: true });
  });

  it('does not pretend when the voice gives up, or somebody else talks', () => {
    pickUp();
    finish();
    expect(now()).toMatchObject({ playing: null, isSilent: true });
    again();
    useSpoken.getState().tell([{ text: 'Hello', voice: 'greta' }]);
    expect(now()).toMatchObject({ playing: null, isSilent: true });
    expect(said()).toEqual(['Hello']);
  });

  it('does not wait for ever for a voice that never comes', () => {
    vi.useFakeTimers();
    pickUp();
    vi.advanceTimersByTime(10_000);
    expect(now()).toMatchObject({ playing: null, isSilent: true });
    expect(said()).toEqual([]);
    again();
    begin();
    vi.advanceTimersByTime(10_000);
    expect(now()).toMatchObject({ playing: 'fast', isSilent: false });
  });
});

describe('the question', () => {
  beforeEach(() => {
    pickUp(true);
    hear();
    goOn();
  });

  it('is answered only once, and a miss brings the call back', () => {
    const wrong = now().options.find((one) => one !== RIGHT)!;
    goOn();
    expect(now().step).toBe('ask');
    answer(wrong);
    answer(RIGHT);
    expect(now().answer).toBe(wrong);
    expect(diary()[callKey(call)]).toMatchObject({ times: 1, last: 'missed' });
    goOn();
    goOn();
    expect(useCalls.getState().now).toBeNull();
    pickUp();
    expect(now().call).toBe(call.id);
  });

  it('leaves no trace when you hang up before the answer', () => {
    leave();
    expect(diary()).toEqual({});
  });
});

describe('it ends', () => {
  beforeEach(() => {
    useWorld.getState().setNear(PHONE);
    useWorld.getState().act();
    expect(now()).toMatchObject({ call: call.id, isThere: true });
  });
  const expectOver = () => {
    expect(useCalls.getState().now).toBeNull();
    expect(said()).toEqual([]);
  };

  it('when you walk away', () => {
    useWorld.getState().setNear(null);
    expectOver();
  });
  it('when the menu opens, turns a page or closes', () => {
    useMenu.getState().open('places');
    expectOver();
    pickUp();
    useMenu.getState().close();
    expectOver();
  });
  it('when a meeting starts', () => {
    useGame.getState().openBriefing('small-talk');
    expectOver();
  });
});

it('goes on with the key of the rabbit, and offers no words to practise', () => {
  useGame.getState().collectKeyword('verdict');
  const { setNear, act, practise } = useWorld.getState();
  setNear(PHONE);
  expect(ringing(PHONE)).toEqual([{ text: call.say.en, voice: call.who, isFast: true }]);
  expect(ringing('greta')).toEqual([]);
  practise();
  expect(useCalls.getState().now).toBeNull();
  act();
  hear();
  act();
  expect(now().step).toBe('ask');
});

describe('the page', () => {
  const html = () => renderToStaticMarkup(createElement(Call, { now: now() })).replace(/ class="[^"]*"/g, '');
  /** In the text or in an attribute. */
  const has = (page: string, word: string) => new RegExp(`(?<![\\w'])${word.replace(/[?.!,]/g, '').replace(/'/g, '(&#x27;|\')')}(?![\\w'])`, 'i').test(page);
  // The caller's name, the labels and the hints use a few common words of their own.
  const ownWords = (line: string) => wordsOf(findCall(line)).map(({ text }) => text).filter((word) => !/^(a|i|it|the|is|you|for|now|on|to|we're|what|word|just|no)[?.!,]*$/i.test(word));

  it.each(calls)('does not give away the hidden words of $id', ({ id }) => {
    pickUp();
    useCalls.setState({ now: { ...now(), call: id } });
    const count = wordsOf(findCall(id)).length;
    const page = html();
    expect(page).toContain(`Word 1 of ${count}, hidden`);
    expect(page).toContain(`Word ${count} of ${count}, hidden`);
    for (const word of ownWords(id)) expect(has(page, word), word).toBe(false);
  });

  it('gives a screen reader the word it asks for, and only that', () => {
    pickUp();
    show(0);
    const page = html();
    const [{ text, full }] = wordsOf(call);
    expect(page).toContain(`Word 1 of ${wordsOf(call).length}: ${text}, short for ${full}`);
    expect(page).toMatch(new RegExp(`role="status">.*${text}, short for ${full}`));
    expect(has(page, 'invoice')).toBe(false);
  });

  it('shows the line as it sounds when nobody can be heard, and keeps only the full words back', () => {
    mute();
    pickUp();
    expect(html()).toContain('invoice');
    expect(html()).toContain(`Word 1 of ${wordsOf(call).length}: Lemme, full form hidden`);
    expect(html()).not.toContain('Let me');
    show(0);
    expect(html()).toContain('Lemme, short for Let me');
  });
});
