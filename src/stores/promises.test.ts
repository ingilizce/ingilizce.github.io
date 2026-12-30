import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { folk } from '../game/content';
import { emptyProgress, recordEvent } from '../game/progress';
import { findRequest, knotOf, promiseEvent, requests, warmEvent, type State, type Way } from '../game/promises';
import type { Mode, Progress } from '../game/types';
import { errandPartner } from '../scenes/ErrandMark';
import { offerOf, useErrands } from './errands';
import { useGame } from './game';
import { useGossip } from './gossip';
import { feelingNow, handoverSpeech, isGift, lineNow, thingFor, usePromises, wayOf } from './promises';
import { useSpoken } from './spoken';
import { useWords } from './words';
import { MEETING, helloLine, useWorld } from './world';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_000 * DAY;
const LANTERN = 'maya-lantern';
const HONEY = 'victor-honey';
const p = () => usePromises.getState();
const game = () => useGame.getState();
const world = () => useWorld.getState();
const said = () => useSpoken.getState().parts;
const how = (id: string) => game().progress.diary[promiseEvent(id)]?.last;
const setProgress = (progress: Progress) => useGame.setState({ progress });
/** Leaves this in the diary, some time ago. */
const wrote = (id: string, state: State, ago = 0) => setProgress(recordEvent(game().progress, promiseEvent(id), state, Date.now() - ago));

/** Plays a meeting to its end, however badly. */
function play(mode: Mode = 'talk') {
  game().openBriefing('meeting-disagree', mode);
  game().start();
  for (let i = 0; i < 80 && game().screen === 'meeting'; i++) {
    const { rounds, index } = game();
    const round = rounds[index];
    if (round.kind === 'ask') game().commit(round.commitments[0].id);
    else if (round.kind === 'tune') game().say();
    else if ('options' in round) game().choose(round.options[0].id);
    else if (round.kind === 'build') {
      game().placeTile(round.tiles[0].id);
      game().say();
    } else game().giveUp();
    game().next();
  }
  expect(game().screen).toBe('result');
}
/** Somebody stops you, with chance on their side. */
function getAsked() {
  vi.spyOn(Math, 'random').mockReturnValue(0.1);
  play();
  p().begin();
  return p().scene!;
}
const brief = () => {
  game().openMap();
  game().openBriefing('greetings');
  p().begin();
  return p().scene;
};

beforeEach(() => {
  vi.useFakeTimers({ now: NOW });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  for (const store of [useGame, useWords, useWorld, useErrands, usePromises, useGossip, useSpoken]) (store as typeof useWords).setState(store.getInitialState() as never, true);
  setProgress(emptyProgress());
  world().enter();
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('after a meeting', () => {
  test.each<[Way['id'], (id: string) => State]>([
    ['firm', () => 'firm'],
    ['loose', () => 'loose'],
    ['no', () => 'declined'],
    ['trap', (id) => findRequest(id).trap.means],
  ])('somebody asks, and hears what %s means', (way, state) => {
    const scene = getAsked();
    const { who, ask } = findRequest(scene.id);
    expect(scene).toMatchObject({ kind: 'ask', answer: null });
    expect([...scene.options].sort()).toEqual(['firm', 'loose', 'no', 'trap']);
    expect(said()).toEqual([{ text: ask.say.en, voice: who }]);
    expect(game().progress.diary).not.toHaveProperty(promiseEvent(scene.id));
    p().answer('honest');
    expect(p().scene!.answer).toBeNull();
    p().answer(way);
    expect(how(scene.id)).toBe(state(scene.id));
    const { reaction, isGood, text } = wayOf(p().scene!)!;
    expect(said()).toEqual([...(isGood ? [{ text, voice: 'you' }] : []), { text: reaction.en, voice: who }]);
    expect(lineNow()).toEqual({ who, say: reaction });
    expect(feelingNow(who)).not.toBeNull();
    // One answer, and it stands.
    p().answer('no');
    expect(game().progress.diary[promiseEvent(scene.id)].times).toBe(1);
  });

  test('often nobody asks; never after a dream or a story', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0.7);
    play();
    expect(p().scene).toBeNull();
    vi.spyOn(Math, 'random').mockReturnValue(0.1);
    play('dream');
    expect(p().scene).toBeNull();
    play('story');
    expect(p().scene).toBeNull();
  });

  test('walking off without an answer promises nothing', () => {
    const { id } = getAsked();
    game().openMap();
    expect(p().scene).toBeNull();
    expect(said()).toEqual([]);
    expect(how(id)).toBeUndefined();
    p().answer('firm');
    expect(how(id)).toBeUndefined();
  });

  test('playing again at once is no answer either', () => {
    const { id } = getAsked();
    game().start();
    expect(p().scene).toBeNull();
    expect(how(id)).toBeUndefined();
  });
});

describe('before a later meeting', () => {
  test('nobody says a word until it is due', () => {
    wrote(LANTERN, 'firm');
    expect(brief()).toBeNull();
    vi.advanceTimersByTime(9 * HOUR);
    expect(brief()).toMatchObject({ id: LANTERN, kind: 'due', knot: 'firm' });
    expect(said()[0].text).toBe(findRequest(LANTERN).due.firm.say.en);
  });

  test.each(['ask-time', 'honest'] as const)('the date moves once: %s, then the truth', (way) => {
    wrote(LANTERN, 'loose', DAY);
    expect(brief()!.knot).toBe('loose');
    p().answer(way);
    expect(how(LANTERN)).toBe('moved');
    expect(brief()).toBeNull();
    vi.advanceTimersByTime(DAY);
    expect(brief()).toMatchObject({ kind: 'last', knot: 'moved' });
    p().answer(way);
    expect(how(LANTERN)).toBe('moved');
    p().answer('admit');
    expect(how(LANTERN)).toBe('admitted');
    vi.advanceTimersByTime(DAY);
    expect(brief()).toBeNull();
  });

  test.each([
    ['firm', 'bad'],
    ['loose', 'bad'],
    ['moved', 'bad'],
    ['moved', 'again'],
  ] as const)('%s and %s: the knot comes undone, and the meeting still starts', (knot, way) => {
    wrote(LANTERN, knot, 2 * DAY);
    brief();
    p().answer(way);
    expect(how(LANTERN)).toBe('broken');
    expect(wayOf(p().scene!)!.reaction.en).toBe((way === 'again' ? findRequest(LANTERN).again.reaction : findRequest(LANTERN).bad.reaction[knot === 'loose' ? 'loose' : 'firm']).say.en);
    game().start();
    expect(game().screen).toBe('meeting');
    expect(p().scene).toBeNull();
    expect(brief).not.toThrow();
  });

  test('left without an answer it stays open, and they ask again next time', () => {
    wrote(LANTERN, 'firm', DAY);
    brief();
    game().start();
    expect(game().screen).toBe('meeting');
    expect(how(LANTERN)).toBe('firm');
    game().openMap();
    expect(brief()).toMatchObject({ id: LANTERN, kind: 'due' });
  });

  test('from one briefing to another, and not in a story or a dream', () => {
    wrote(LANTERN, 'firm', DAY);
    wrote(HONEY, 'loose', DAY + HOUR);
    expect(brief()!.id).toBe(HONEY);
    p().answer('honest');
    game().openBriefing('small-talk');
    expect(p().scene!.id).toBe(LANTERN);
    game().openBriefing('meeting-disagree', 'story');
    expect(p().scene).toBeNull();
    game().openBriefing('meeting-disagree');
    expect(p().scene!.id).toBe(LANTERN);
  });

  test('after a month it is a joke, told once', () => {
    wrote(LANTERN, 'firm', 40 * DAY);
    expect(brief()).toMatchObject({ kind: 'lapsed', options: [] });
    expect(said()).toEqual([{ text: findRequest(LANTERN).late.say.en, voice: 'maya' }]);
    expect(how(LANTERN)).toBe('lapsed');
    expect(p().scene).not.toBeNull();
    expect(brief()).toBeNull();
  });

  test('what you kept gets a warm word, once', () => {
    wrote(LANTERN, 'kept', DAY);
    expect(brief()).toMatchObject({ kind: 'warm' });
    expect(game().progress.diary[warmEvent(LANTERN)].last).toBe('told');
    expect(feelingNow('maya')).toBeGreaterThan(0);
    expect(feelingNow('helen')).toBeNull();
    expect(brief()).toBeNull();
  });

  test('with the clock set back it is due at once and can still be answered', () => {
    wrote(LANTERN, 'firm');
    vi.setSystemTime(NOW - 400 * DAY);
    expect(brief()).toMatchObject({ kind: 'due' });
    p().answer('honest');
    expect(game().progress.diary[promiseEvent(LANTERN)]).toMatchObject({ last: 'moved', at: Date.now() });
    expect(brief()).toBeNull();
  });
});

describe('in the forest', () => {
  test('from the neighbour to the table', () => {
    wrote(HONEY, 'loose');
    const { hand, kept } = findRequest(HONEY);
    world().setNear('pip');
    expect(thingFor('otto')).toBeNull();
    p().fetch(thingFor('pip')!.id);
    expect(p().fetched).toEqual({ id: HONEY, step: 'handed' });
    expect(handoverSpeech()).toEqual({ who: 'pip', text: hand.say.en });
    expect(errandPartner('pip')).not.toBeNull();
    expect(said()).toEqual([{ text: hand.say.en, voice: 'pip' }]);
    world().act();
    expect(p().fetched!.step).toBe('carried');
    // The main key is for talking again.
    world().act();
    expect(helloLine(world().talk)).not.toBeNull();
    expect(how(HONEY)).toBe('loose');

    world().setNear(MEETING);
    expect(isGift(p().fetched, MEETING)).toBe(true);
    world().act();
    expect(game().screen).toBe('map');
    expect(how(HONEY)).toBe('kept');
    expect(handoverSpeech()).toEqual({ who: 'victor', text: kept.say.en });
    expect(feelingNow('victor')).toBeGreaterThan(0);
    world().act();
    expect(p().fetched).toBeNull();
    world().act();
    expect(game().screen).toBe('briefing');
    expect(p().scene).toBeNull();
  });

  test('you never carry two things, and errands go on as before', () => {
    const phrases = Object.fromEntries(['mind-if-i-push-back', 'rather-not-commit'].map((id) => [id, { box: 1, seen: 1, missed: 0, lastSeen: NOW - DAY }]));
    setProgress({ ...emptyProgress(), phrases, diary: Object.fromEntries(folk.map(({ id }) => [`met-${id}`, { times: 1, last: 'talk', at: NOW - DAY }])) });
    wrote(HONEY, 'firm');
    wrote(LANTERN, 'firm');
    expect(offerOf('pip')).not.toBeNull();
    p().fetch(HONEY);
    p().fetch(LANTERN);
    expect(p().fetched!.id).toBe(HONEY);
    expect(offerOf('pip')).toBeNull();
    useErrands.getState().offer('pip');
    expect(useErrands.getState().errand).toBeNull();
    p().drop();
    expect(how(HONEY)).toBe('firm');

    useErrands.getState().offer('pip');
    useErrands.getState().accept();
    expect(thingFor('pip')).toBeNull();
    p().fetch(HONEY);
    expect(p().fetched).toBeNull();
    useErrands.getState().drop();
    p().fetch(HONEY);
    p().give();
    // Empty hands again.
    expect(offerOf('otto')).not.toBeNull();
  });

  test('walking away takes it along; the keywords wait while somebody talks', () => {
    wrote(HONEY, 'firm');
    game().collectKeyword('verdict');
    world().setNear('pip');
    p().fetch(HONEY);
    world().practise();
    expect(useWords.getState().practice).toBeNull();
    world().setNear(null);
    expect(p().fetched!.step).toBe('carried');
    expect(said()).toEqual([]);
    game().openBriefing('greetings');
    game().openMap();
    expect(p().fetched!.step).toBe('carried');
  });

  test('only what is still open can be fetched', () => {
    p().fetch(HONEY);
    wrote(HONEY, 'broken');
    p().fetch(HONEY);
    expect(p().fetched).toBeNull();
    p().give();
    expect(how(HONEY)).toBe('broken');
  });
});

describe('both at once', () => {
  test('brought in the middle of the question', () => {
    wrote(HONEY, 'moved', 3 * DAY);
    brief();
    p().fetch(HONEY);
    p().give();
    expect(how(HONEY)).toBe('kept');
    expect(p().scene).toBeNull();
    expect(said()).toEqual([{ text: findRequest(HONEY).kept.say.en, voice: 'victor' }]);
    game().start();
    expect(p().fetched).toBeNull();
  });

  test('with it in your hands, even a month is no joke', () => {
    wrote(HONEY, 'firm', 40 * DAY);
    p().fetch(HONEY);
    expect(brief()).toBeNull();
    expect(p().fetched!.step).toBe('carried');
    p().give();
    expect(how(HONEY)).toBe('kept');
  });
});

describe('progress that goes away or comes back', () => {
  test('deleting it takes the question, the thing and the knot', () => {
    wrote(HONEY, 'firm', DAY);
    p().fetch(HONEY);
    brief();
    expect(p().scene).not.toBeNull();
    game().resetProgress();
    expect(p().scene).toBeNull();
    expect(p().fetched).toBeNull();
    expect(useErrands.getState().isFull).toBe(false);
    p().answer('honest');
    p().give();
    expect(game().progress.diary).toEqual({});
  });

  test('a loaded file brings its promises along', () => {
    wrote(HONEY, 'loose', DAY);
    const text = game().exportProgress();
    game().resetProgress();
    expect(brief()).toBeNull();
    expect(game().importProgress(text)).toBe(true);
    expect(knotOf(game().progress, HONEY)).toBe('loose');
    expect(brief()).toMatchObject({ id: HONEY, kind: 'due' });
  });

  test('a request ends if this colleague is already waiting for something', () => {
    const { id } = getAsked();
    const other = requests.find((one) => one.id !== id && one.who === findRequest(id).who)!;
    wrote(other.id, 'firm');
    expect(p().scene).toBeNull();
  });
});
