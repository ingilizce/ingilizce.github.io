import { describe, expect, it } from 'vitest';
import messagesJson from '../content/scenes/messages.json';
import { tableSituation } from '../stores/world';
import { folk } from './content';
import { people, spotOf } from './errands';
import { metEvent, talkWith } from './gossip';
import { ARRIVALS, findMessage, heardEvent, messageEvent, messages, originalOf, pickMessage, reportFrom, versionOf, versionsOf } from './messages';
import { messagesSchema } from './messagesSchema';
import { MAX_NAME, address, callsYou } from './name';
import { emptyProgress, parseProgress, recordEvent } from './progress';
import type { Bilingual } from './schema';
import type { Progress } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_000 * DAY;
const folkIds = folk.map((one) => one.id);
const cast = tableSituation.cast.map((one) => one.id);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectFits = ({ en, tr }: Bilingual, most: number) => {
  for (const text of [en, tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(most);
};
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);

describe('messages in the content', () => {
  const { ablative, messages: all } = messagesSchema.parse(messagesJson);

  it('come from everybody and go to everybody', () => {
    expectUnique(all.map((one) => one.id));
    const everybody = [...folkIds, ...cast].sort();
    expect([...new Set(all.map((one) => one.from))].sort()).toEqual(everybody);
    expect([...new Set(all.map((one) => one.to))].sort()).toEqual(everybody);
    expect(Object.keys(ablative).sort()).toEqual(everybody);
    expect(Object.keys(people).sort()).toEqual(everybody);
  });

  it('are a walk: nobody at the table sends you to somebody else at the table', () => {
    for (const { from, to } of all) expect(spotOf(from)).not.toBe(spotOf(to));
  });

  it('have mistakes, blame and sides taken', () => {
    const kinds = all.map((one) => one.slip.kind);
    expect(new Set(kinds)).toEqual(new Set(['mistake', 'blame', 'sides']));
    expect(kinds.filter((kind) => kind === 'mistake').length).toBeGreaterThanOrEqual(4);
  });

  describe.each(all)('$id', (one) => {
    it('fits on the screen', () => {
      expectFits(originalOf(one), 230);
      // One breath is as long as the voices are used to.
      for (const { say } of one.message) expectFits(say, 135);
      expectFits(one.line.say, 115);
      for (const fact of one.facts) expectFits(fact, 34);
      for (const { text, why, reaction } of versionsOf(one)) {
        expect(text.length, text).toBeLessThanOrEqual(140);
        expectFits(why, 175);
        expectFits(reaction, 90);
      }
      for (const { say } of Object.values(one.later)) expectFits(say, 165);
    });

    it('has four different versions, and only the kind one loses something', () => {
      const versions = versionsOf(one);
      expect(versions.map(({ id }) => id)).toEqual(ARRIVALS);
      expectUnique(versions.map(({ text }) => text));
      for (const { id, arrived } of versions) {
        expect(arrived).toHaveLength(one.facts.length);
        expect(arrived.includes(false)).toBe(id === 'soft');
      }
      for (const i of one.soft.loses) expect(one.facts).toHaveProperty([i]);
      expect(versions.filter(({ isGood }) => !isGood).length).toBe(one.slip.kind === 'mistake' ? 1 : 0);
    });

    it('has another end for each of them, and calls you by your name', () => {
      expectUnique(Object.values(one.later).map(({ say }) => say.en));
      for (const say of [originalOf(one), ...Object.values(one.later).map((end) => end.say)]) for (const text of [say.en, say.tr]) expect(callsYou(text), text).toBe(true);
    });
  });
});

/** Things that happened, one hour after the other. */
const after = (...events: [event: string, how: string][]): Progress => events.reduce((progress, [event, how], i) => recordEvent(progress, event, how, NOW + i * HOUR), emptyProgress());
const [CHOIR, HEALTH, CHEESE] = ['choir-at-eight', 'health-check', 'mothers-cheese'];
const picked = (progress: Progress, now = NOW, senders = folkIds, away: string[] = []) => pickMessage(progress, now, senders, away)?.id ?? null;

describe('who has a message for you', () => {
  it('is somebody from the start, at the dock and at the table', () => {
    expect(picked(emptyProgress())).toBe(CHOIR);
    expect(cast).toContain(pickMessage(emptyProgress(), NOW, cast, [])!.from);
    expect(picked(emptyProgress(), NOW, [])).toBeNull();
  });

  it('is somebody else if you turn it down, or if one of them has an errand', () => {
    expect(picked(emptyProgress(), NOW, folkIds, [CHOIR])).toBe(HEALTH);
    expect(picked(emptyProgress(), NOW, ['pip'])).toBe(CHEESE);
  });

  it('is nobody until you have heard what came of the last one, or for a rest', () => {
    const passed = after([messageEvent(CHOIR), 'soft']);
    expect(picked(passed, NOW + HOUR)).toBeNull();
    expect(picked(passed, NOW + DAY)).toBe(HEALTH);
    expect(picked(recordEvent(passed, heardEvent(CHOIR), 'told', NOW + HOUR), NOW + HOUR)).toBe(HEALTH);
  });

  it('has something new for as long as there is something, and then the oldest', () => {
    let progress = emptyProgress();
    const own = messages.filter(({ from }) => folkIds.includes(from)).map(({ id }) => id);
    const order = own.map((_, i) => {
      const id = picked(progress, NOW + i)!;
      progress = recordEvent(recordEvent(progress, messageEvent(id), 'whole', NOW + i), heardEvent(id), 'told', NOW + i);
      return id;
    });
    expect(order).toEqual(own);
    expect(picked(progress, NOW + HOUR)).toBeNull();
    expect(picked(progress, NOW + DAY)).toBe(CHOIR);
  });

  it('does not wait for years after the clock was set back', () => {
    const progress = recordEvent(emptyProgress(), messageEvent(CHOIR), 'whole', NOW + 400 * DAY);
    expect(picked(progress)).toBe(HEALTH);
  });
});

describe('what comes of it', () => {
  it('is told by the sender, once each time', () => {
    const passed = after([messageEvent(CHOIR), 'raw']);
    expect(reportFrom(passed, ['otto'])).toMatchObject({ how: 'raw' });
    expect(reportFrom(passed, ['greta', ...cast])).toBeNull();
    const heard = recordEvent(passed, heardEvent(CHOIR), 'told', NOW + HOUR);
    expect(reportFrom(heard, ['otto'])).toBeNull();
    expect(reportFrom(recordEvent(heard, messageEvent(CHOIR), 'whole', NOW + DAY), ['otto'])).toMatchObject({ how: 'whole' });
  });

  it('is the newest first, and nothing for endings we do not know', () => {
    const two = after([messageEvent(CHOIR), 'whole'], [messageEvent('leaning-post'), 'soft']);
    expect(reportFrom(two, ['otto'])!.message.id).toBe('leaning-post');
    const strange = after([messageEvent(CHOIR), 'by-pigeon'], ['message-of-the-future', 'whole']);
    expect(reportFrom(strange, folkIds)).toBeNull();
    expect(picked(strange, NOW + HOUR)).toBe(HEALTH);
  });

  it.each(ARRIVALS)('a neighbour says it at the next chat: %s', (how) => {
    const progress = after([metEvent('otto'), 'talk'], [messageEvent(CHOIR), how]);
    const saved = parseProgress(JSON.stringify(progress))!;
    expect(talkWith('otto', saved)).toEqual({ kind: 'thanks', lines: [findMessage(CHOIR).later[how].say], event: heardEvent(CHOIR) });
    expect(talkWith('otto', recordEvent(saved, heardEvent(CHOIR), 'told', NOW + DAY)).kind).toBe('hello');
  });

  it('is about what you said', () => {
    expect(versionOf(findMessage(CHOIR), 'soft').text).toBe(findMessage(CHOIR).soft.say);
  });
});
