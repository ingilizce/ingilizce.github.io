import { beforeEach, describe, expect, it, vi } from 'vitest';
import { RIGHT, diaryKey, scenesAt } from '../game/overhear';
import { emptyProgress } from '../game/progress';
import { planLine, seatHeard } from '../scenes/director';
import { useGame } from './game';
import { useMenu } from './menu';
import { awaiting, gazeNow, isCaught, saidNow, useOverhear } from './overhear';
import { useSpoken } from './spoken';
import { useWorld } from './world';

const [scene] = scenesAt('table');
const last = scene.lines.length - 1;
const now = () => useOverhear.getState().now!;
const { hide, goOn, again, answer, showWords, leave } = useOverhear.getState();
const wrong = () => now().options.find((one) => one !== RIGHT)!;
/** What useSpeech.ts reports while the voices speak. */
const reach = (at: number) => useSpoken.setState({ at });
const finish = () => useSpoken.setState({ at: null, isOver: true });
const hearAll = () => {
  scene.lines.forEach((_, i) => reach(i));
  finish();
};

beforeEach(() => {
  leave();
  useSpoken.setState({ parts: [], next: [], at: null, isOver: false, canSpeak: true });
  useGame.setState({ screen: 'map', situation: null, progress: emptyProgress() });
  useMenu.setState({ page: null });
  useWorld.setState({ mode: 'walking', near: null, talk: null });
});

describe('by ear', () => {
  it('says all the lines and follows them, without the words', () => {
    hide('table', 'bush-east');
    expect(useSpoken.getState().parts.map((part) => part.text)).toEqual(scene.lines.map((line) => line.say.en));
    expect(now()).toMatchObject({ line: -1, isPlaying: true, isRead: false, isSilent: false });
    reach(0);
    reach(1);
    expect(saidNow(now())).toBe(scene.lines[1]);
    goOn();
    expect(now().step).toBe('listen');
    for (let i = 2; i <= last; i++) reach(i);
    finish();
    expect(now()).toMatchObject({ isPlaying: false, isKnown: true, isRead: false });
    goOn();
    expect(now().step).toBe('ask');
  });

  it('shows the words when asked, and lets you go on at once', () => {
    hide('table');
    reach(0);
    showWords(true);
    expect(now()).toMatchObject({ isRead: true, isPlaying: true });
    goOn();
    expect(now().step).toBe('ask');
    expect(useSpoken.getState().parts).toEqual([]);
  });

  it('can be heard again, also from an open question, which waits', () => {
    hide('table');
    hearAll();
    again();
    expect(now()).toMatchObject({ isPlaying: true, line: -1 });
    hearAll();
    goOn();
    const { options } = now();
    again();
    expect(now()).toMatchObject({ step: 'listen', isPlaying: true, options });
    goOn();
    expect(now()).toMatchObject({ step: 'ask', isPlaying: false, options });
  });
});

describe('without a sound', () => {
  it('shows line after line', () => {
    useSpoken.setState({ canSpeak: false });
    hide('table');
    expect(useSpoken.getState().parts).toEqual([]);
    for (let i = 0; i <= last; i++) {
      expect(now()).toMatchObject({ step: 'listen', line: i, isSilent: true, isKnown: i === last });
      goOn();
    }
    expect(now().step).toBe('ask');
    again();
    expect(now()).toMatchObject({ step: 'listen', line: last, isKnown: true });
  });

  it('goes on in writing when the sound is switched off in the middle', () => {
    hide('table');
    reach(0);
    reach(2);
    useSpoken.setState({ canSpeak: false });
    expect(now()).toMatchObject({ line: 2, isPlaying: false, isSilent: true, isKnown: false });
    goOn();
    expect(now().line).toBe(3);
    // And back on: it can be heard from the start.
    useSpoken.setState({ canSpeak: true });
    again();
    expect(now()).toMatchObject({ line: -1, isPlaying: true, isSilent: false });
  });

  it('does not pretend when the voices give up', () => {
    hide('table');
    finish();
    expect(now()).toMatchObject({ line: 0, isPlaying: false, isSilent: true, isKnown: false });
  });

  it('does not wait for ever for a voice that never comes', () => {
    vi.useFakeTimers();
    hide('table');
    vi.advanceTimersByTime(10_000);
    expect(now()).toMatchObject({ line: 0, isPlaying: false, isSilent: true });
    leave();
    hide('table');
    reach(0);
    vi.advanceTimersByTime(10_000);
    expect(now()).toMatchObject({ isPlaying: true, isSilent: false });
    vi.useRealTimers();
  });

  it('gives way when somebody else starts to talk', () => {
    hide('table');
    reach(1);
    useSpoken.getState().tell([{ text: 'Hello', voice: 'greta' }]);
    expect(now()).toMatchObject({ line: 1, isPlaying: false, isSilent: true });
  });
});

describe('the questions', () => {
  beforeEach(() => {
    hide('table', 'bush-east');
    hearAll();
    goOn();
  });

  it('lead to the words, and into the diary as understood', () => {
    answer(RIGHT);
    expect(isCaught(now())).toBe(false);
    expect(useGame.getState().progress.diary).toEqual({});
    goOn();
    expect(now()).toMatchObject({ step: 'ask', question: 1, answer: null });
    answer(RIGHT);
    expect(useGame.getState().progress.diary[diaryKey(scene)]).toMatchObject({ times: 1, last: 'understood' });
    goOn();
    expect(now().step).toBe('end');
    goOn();
    expect(useOverhear.getState().now).toBeNull();
  });

  it('get you noticed after a wrong answer, and are answered only once', () => {
    expect(gazeNow(now(), 'maya')).not.toBe('you');
    answer(wrong());
    expect(isCaught(now())).toBe(true);
    expect(gazeNow(now(), 'maya')).toBe('you');
    expect(gazeNow(now(), 'greta')).toBeNull();
    expect(saidNow(now())).toBe(scene.caught[0]);
    expect(useSpoken.getState().parts).toEqual([{ text: scene.caught[0].say.en, voice: scene.caught[0].who }]);
    answer(RIGHT);
    again();
    expect(now()).toMatchObject({ step: 'ask', missed: 1 });
    goOn();
    answer(RIGHT);
    expect(useGame.getState().progress.diary[diaryKey(scene)].last).toBe('missed');
  });

  it('leave no trace when you go before the last answer', () => {
    answer(RIGHT);
    leave();
    expect(useGame.getState().progress.diary).toEqual({});
  });
});

describe('it ends', () => {
  beforeEach(() => {
    useWorld.getState().setNear('bush-east');
    useWorld.getState().act();
    expect(now()).toMatchObject({ scene: scene.id, spot: 'bush-east' });
  });
  const expectOver = () => {
    expect(useOverhear.getState().now).toBeNull();
    expect(useSpoken.getState().parts).toEqual([]);
  };

  it('when you walk away', () => {
    useWorld.getState().setNear(null);
    expectOver();
  });
  it('when the menu opens, turns a page or closes', () => {
    useMenu.getState().open('places');
    expectOver();
    hide('post');
    useMenu.getState().close();
    expectOver();
  });
  it('when a meeting starts', () => {
    useGame.getState().openBriefing('small-talk');
    expectOver();
  });
});

it('offers no words to practise in a bush', () => {
  useGame.getState().collectKeyword('verdict');
  useWorld.getState().setNear('bush-hill');
  useWorld.getState().practise();
  expect(useOverhear.getState().now).toBeNull();
  expect(awaiting('bush-hill')).toHaveLength(scenesAt('post')[0].lines.length);
  expect(awaiting('greta')).toEqual([]);
  expect(awaiting(null)).toEqual([]);
});

describe('the faces at the table', () => {
  const heard = (voice: string) => ({ voice, from: 0, to: 2, levels: new Float32Array(1) });

  it('belong to the voices, also when no meeting has been played yet', () => {
    const s = useGame.getState();
    expect(s.situation).toBeNull();
    expect(['maya', 'victor', 'helen', 'you', 'greta'].map((id) => seatHeard(s, heard(id), 1))).toEqual(['left', 'middle', 'right', 'you', null]);
    expect(seatHeard(s, heard('maya'), 3)).toBeNull();
  });

  it('move for a line that nobody can hear', () => {
    expect(planLine(scene.lines[0], 10)).toMatchObject([{ voice: 'middle', from: 10 }]);
    expect(planLine(scenesAt('post')[0].lines[0], 10)).toEqual([]);
    expect(planLine(null, 10)).toEqual([]);
  });
});
