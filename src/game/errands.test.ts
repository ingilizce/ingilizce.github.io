import { describe, expect, it } from 'vitest';
import errandsJson from '../content/scenes/errands.json';
import gossipJson from '../content/scenes/gossip.json';
import { MEETING, tableSituation } from '../stores/world';
import { findSituation, folk, roadmap } from './content';
import { ERRANDS, TABLE, answersFor, errandEvent, errands, optionsFor, personOf, phraseOf, pickErrand, spotOf } from './errands';
import { errandsSchema, gossipSchema } from './errandsSchema';
import { seeded } from './fixture';
import { findFloor, floorEvent } from './floor';
import { gossip, metEvent, talkWith } from './gossip';
import { MAX_NAME, address } from './name';
import { emptyProgress, recordAnswer, recordEvent } from './progress';
import { promiseEvent, requests } from './promises';
import type { Bilingual } from './schema';
import { strollEvent, strolls } from './stroll';
import { findTrade, tradeEvent } from './trade';
import type { Progress } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_000 * DAY;
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectFits = ({ en, tr }: Bilingual, most: number) => {
  for (const text of [en, tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(most);
};
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);
const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}' ]/gu, '').trim();

const folkIds = folk.map((one) => one.id);
const situations = roadmap.tracks.flatMap((t) => t.stops).flatMap((stop) => (stop.situation ? [findSituation(stop.situation)!] : []));

describe('errands in the content', () => {
  const { people, errands: all } = errandsSchema.parse(errandsJson);

  it('know everybody who can get something', () => {
    expect(Object.keys(people).sort()).toEqual([...folkIds, ...tableSituation.cast.map((one) => one.id)].sort());
    expect(TABLE).toBe(MEETING);
  });

  it('have their own ids and phrases, from every neighbour and every situation', () => {
    expectUnique(all.map((one) => one.id));
    expectUnique(all.map((one) => one.phrase));
    for (const id of folkIds) expect(all.filter((one) => one.from === id).length).toBeGreaterThanOrEqual(4);
    for (const { phrases } of situations) expect(all.filter((one) => phrases.some(({ id }) => id === one.phrase)).length).toBeGreaterThanOrEqual(4);
  });

  describe.each(all)('$id', (errand) => {
    it('goes from a neighbour to somebody else, with a phrase that exists', () => {
      expect(folkIds).toContain(errand.from);
      expect(Object.keys(people)).toContain(errand.to);
      expect(errand.to).not.toBe(errand.from);
      expect(personOf(errand.to).name).toBeTruthy();
      expect(phraseOf(errand)).toBeTruthy();
    });

    it('fits on the screen', () => {
      expectFits(errand.item, 34);
      expectFits(errand.ask.say, 120);
      expectFits(errand.line.say, 90);
      for (const { reaction } of answersFor(errand)) expectFits(reaction, 70);
      for (const { say } of Object.values(errand.thanks)) expectFits(say, 120);
    });

    it('has one right answer, and no two that look the same', () => {
      const answers = answersFor(errand);
      expect(answers.filter((one) => one.isRight).map((one) => one.text)).toEqual([phraseOf(errand).text]);
      expectUnique(answers.map((one) => plain(one.text)));
    });
  });
});

describe('gossip in the content', () => {
  const floors = situations.flatMap(({ id }) => findFloor(id) ?? []);
  const trades = situations.flatMap(({ id }) => findTrade(id) ?? []);
  const all = gossipSchema.parse(gossipJson);

  it('is told by the neighbours, about things that can happen', () => {
    expectUnique(all.map((one) => one.id));
    expect(all.length).toBeGreaterThanOrEqual(12);
    const events = [ERRANDS, 'dream', 'story-launch', ...floors.map(floorEvent), ...trades.map(tradeEvent), ...situations.map(({ id }) => id), ...folkIds.map(metEvent), ...errands.map(({ id }) => errandEvent(id)), ...requests.map(({ id }) => promiseEvent(id)), ...strolls.map(({ id }) => strollEvent(id))];
    for (const { who, when } of all) {
      expect(folkIds).toContain(who);
      expect(events).toContain(when.event);
      if (floors.some((one) => floorEvent(one) === when.event)) for (const how of when.how!) expect(['changed', 'half', 'without']).toContain(how);
      if (trades.some((one) => tradeEvent(one) === when.event)) for (const how of when.how!) expect(['kept', 'paid', 'one', 'none']).toContain(how);
      if (situations.some(({ id }) => id === when.event)) for (const how of when.how!) expect(['great', 'okay', 'bad']).toContain(how);
      if (when.event.startsWith('stroll-')) for (const how of when.how!) expect(['close', 'fine', 'apart']).toContain(how);
      if (when.event.startsWith('promise-')) for (const how of when.how!) expect(['kept', 'broken']).toContain(how);
    }
  });

  it('fits in a speech bubble', () => {
    for (const { say } of all.flatMap((one) => one.lines)) expectFits(say, 120);
  });
});

/** Phrases you know: box, times missed, and days since. */
const knowing = (known: Record<string, [box: number, missed: number, days: number]>): Progress => ({
  ...emptyProgress(),
  phrases: Object.fromEntries(Object.entries(known).map(([id, [box, missed, days]]) => [id, { box, seen: missed + 1, missed, lastSeen: NOW - days * DAY }])),
});
const asked = (progress: Progress, away: string[] = [], now = NOW) => Object.fromEntries(folkIds.map((who) => [who, pickErrand(progress, now, who, away)?.id ?? null]));
const NOBODY = { greta: null, pip: null, otto: null };

describe('who asks for what', () => {
  it('is nobody before you have met a phrase, or while none is due', () => {
    expect(asked(emptyProgress())).toEqual(NOBODY);
    expect(asked(knowing({ 'take-another-look': [2, 1, 1], 'mind-if-i-push-back': [1, 0, 0] }))).toEqual(NOBODY);
  });

  it('is first about a due phrase, then a missed one, then any you have met', () => {
    const missed = { 'rather-not-commit': [2, 1, 1] } as const;
    const met = { 'mind-if-i-push-back': [2, 0, 1] } as const;
    const due = { 'take-another-look': [1, 0, 1] } as const;
    const other = { 'not-sure-i-agree': [0, 1, 0] } as const;
    const know = (...parts: object[]) => knowing(Object.assign({}, ...parts));
    expect(asked(know(missed, met, due))).toEqual({ ...NOBODY, greta: 'fire-drill' });
    // Something is due, but no errand has it.
    expect(asked(know(missed, met, other))).toEqual({ ...NOBODY, pip: 'posters' });
    expect(asked(know(met, other))).toEqual({ ...NOBODY, otto: 'longer-lunch' });
    expect(asked(know(other))).toEqual(NOBODY);
  });

  it('starts with the phrase you know least', () => {
    expect(asked(knowing({ 'take-another-look': [2, 0, 9], 'chat-over-the-moon': [0, 1, 1] })).greta).toBe('certificate');
  });

  it('leaves out what you have turned down, and what you did just now', () => {
    const progress = knowing({ 'take-another-look': [0, 1, 1] });
    expect(asked(progress, ['fire-drill'])).toEqual(NOBODY);
    const done = recordEvent(progress, errandEvent('fire-drill'), 'wrong', NOW);
    expect(asked(done, [], NOW + HOUR)).toEqual(NOBODY);
    expect(asked(done, [], NOW + DAY).greta).toBe('fire-drill');
  });
});

it('offers the phrase and two wrong answers, in any order', () => {
  const random = seeded(3);
  for (const errand of errands) {
    const places = new Set<number>();
    for (let i = 0; i < 40; i++) {
      const options = optionsFor(errand, random);
      expect(options).toHaveLength(3);
      expectUnique(options);
      places.add(options.indexOf(phraseOf(errand).text));
    }
    expect([...places].sort()).toEqual([0, 1, 2]);
  }
  expect(spotOf('maya')).toBe(TABLE);
  expect(spotOf('pip')).toBe('pip');
});

describe('what a neighbour says', () => {
  /** Things that happened, one hour after the other. */
  const after = (...events: [event: string, how: string][]) =>
    events.reduce((progress, [event, how], i) => recordEvent(progress, event, how, NOW + i * HOUR), recordEvent(emptyProgress(), metEvent('greta'), 'talk', NOW - DAY));
  const told = (progress: Progress, who = 'greta') => {
    const { event, lines, kind } = talkWith(who, progress);
    return { event, kind, first: lines[0].en };
  };
  const pieceOf = (id: string) => gossip.find((one) => one.id === id)!.lines[0].say.en;

  it('is the usual hello at first, whatever happened, and when there is no news', () => {
    expect(told(recordEvent(emptyProgress(), 'greetings', 'bad', NOW)).kind).toBe('hello');
    expect(told(after()).kind).toBe('hello');
    expect(told(after(['something-new', 'odd'])).kind).toBe('hello');
    expect(told(after(['greetings', 'odd'])).kind).toBe('hello');
  });

  it('is the newest news first, and only about the last ending', () => {
    const progress = after(['greetings', 'bad'], ['small-talk', 'okay']);
    expect(told(progress)).toMatchObject({ event: 'told-three-silences', first: pieceOf('three-silences') });
    const next = recordEvent(progress, 'told-three-silences', 'told', NOW + DAY);
    expect(told(next)).toMatchObject({ event: 'told-flower-pot' });
    expect(told(recordEvent(next, 'greetings', 'great', NOW + 2 * DAY))).toMatchObject({ event: 'told-knows-your-name' });
  });

  it('knows endings that were written later', () => {
    expect(told(after(['story-launch', 'some-new-ending']))).toMatchObject({ event: 'told-launch-file' });
    expect(told(after(['dream', 'asleep']))).toMatchObject({ event: 'told-asleep-form' });
  });

  it('is told again only if it happens again, and never a third time', () => {
    let progress = after(['greetings', 'bad']);
    const heard = [0, 1, 2, 3].map((week) => {
      progress = recordEvent(progress, 'greetings', 'bad', NOW + week * 7 * DAY);
      const times = [0, 1].map((day) => {
        const { event } = told(progress);
        if (event) progress = recordEvent(progress, event, 'told', NOW + (week * 7 + day + 1) * DAY);
        return event;
      });
      return times;
    });
    expect(heard).toEqual([['told-flower-pot', null], ['told-flower-pot', null], [null, null], [null, null]]);
  });

  it('counts, but only when there is nothing newer, and once', () => {
    let progress = after(['dream', 'asleep']);
    for (let i = 0; i < 6; i++) progress = recordEvent(progress, metEvent('greta'), 'talk', NOW + DAY + i);
    expect(told(progress).event).toBe('told-asleep-form');
    progress = recordEvent(progress, 'told-asleep-form', 'told', NOW + 2 * DAY);
    expect(told(progress).event).toBe('told-regular-visitor');
    progress = recordEvent(progress, 'told-regular-visitor', 'told', NOW + 3 * DAY);
    expect(told(recordEvent(progress, metEvent('greta'), 'talk', NOW + 4 * DAY)).kind).toBe('hello');
  });

  it('is first of all thanks for the last errand, once each time', () => {
    const progress = after([errandEvent('certificate'), 'right'], [errandEvent('fire-drill'), 'wrong'], ['dream', 'asleep']);
    const { thanks } = errands.find((one) => one.id === 'fire-drill')!;
    expect(told(progress)).toEqual({ kind: 'thanks', event: 'thanks-fire-drill', first: thanks.wrong.say.en });
    const thanked = recordEvent(progress, 'thanks-fire-drill', 'told', NOW + DAY);
    expect(told(thanked).kind).toBe('news');
    expect(told(recordEvent(thanked, errandEvent('fire-drill'), 'right', NOW + 2 * DAY)).first).toBe(thanks.right.say.en);
  });
});

it('a phrase from an errand climbs like any other', () => {
  const { phrase } = errands[0];
  const met = recordAnswer(emptyProgress(), phrase, true, NOW);
  expect(recordAnswer(met, phrase, true, NOW + DAY).phrases[phrase].box).toBe(2);
});
