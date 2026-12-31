import { describe, expect, it } from 'vitest';
import promisesJson from '../content/scenes/promises.json';
import { railBlocks } from '../scenes/rail';
import forest from '../scenes/forest.json';
import { findPath, heightAt } from '../scenes/walk';
import { tableSituation } from '../stores/world';
import { folk } from './content';
import { places as leafPlaces } from './leaves';
import { people } from './errands';
import { seeded } from './fixture';
import { MAX_NAME, address } from './name';
import { overheard } from './overhear';
import { emptyProgress, parseProgress, recordEvent } from './progress';
import { feelingOf, findRequest, hasAnswered, knotOf, openPromises, openingOf, pickRequest, promiseEvent, raise, requests, thingAt, warmEvent, waysOf, type Matter, type State } from './promises';
import { promisesSchema } from './promisesSchema';
import type { Bilingual } from './schema';
import type { Progress } from './types';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = 1_000 * DAY;
const cast = tableSituation.cast.map((one) => one.id);
const folkIds = folk.map((one) => one.id);
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectFits = ({ en, tr }: Bilingual, most: number) => {
  for (const text of [en, tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(most);
};
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);

describe('requests in the content', () => {
  const { places, requests: all } = promisesSchema.parse(promisesJson);

  it('are two from everybody at the table, and every neighbour has two of the things', () => {
    expectUnique(all.map((one) => one.id));
    for (const id of cast) expect(all.filter((one) => one.who === id)).toHaveLength(2);
    for (const id of folkIds) expect(all.filter((one) => one.from === id)).toHaveLength(2);
    expect(Object.keys(places).sort()).toEqual([...folkIds].sort());
    for (const { who, from } of all) for (const id of [who, from]) expect(people).toHaveProperty(id);
  });

  it('have traps of both sorts, and every sort of bad answer', () => {
    expect(new Set(all.map((one) => one.trap.means))).toEqual(new Set(['firm', 'declined']));
    expect(new Set(all.map((one) => one.bad.kind))).toEqual(new Set(['excuse', 'sorry', 'word-for-word']));
  });

  describe.each(all)('$id', (one) => {
    it('fits on the screen', () => {
      expectFits(one.item, 34);
      for (const { say } of [one.ask, one.hand, one.kept, one.warm, one.late, ...Object.values(one.due)]) expectFits(say, 120);
      const matters: Matter[] = [
        { id: one.id, kind: 'ask', knot: null },
        ...(['firm', 'loose'] as const).map((knot) => ({ id: one.id, kind: 'due' as const, knot })),
        { id: one.id, kind: 'last', knot: 'moved' },
      ];
      for (const matter of matters) {
        const ways = waysOf(matter);
        expectUnique(ways.map(({ text }) => text.toLowerCase()));
        for (const { text, why, reaction } of ways) {
          expect(text.length, text).toBeLessThanOrEqual(80);
          expectFits(why, 175);
          expectFits(reaction, 90);
        }
      }
    });
  });
});

describe('the rope in the forest', () => {
  const start = { x: forest.spawn[0], z: forest.spawn[1] };
  it('stands on dry ground, clear of everything else there', () => {
    for (const [x, z, r] of railBlocks) {
      expect(heightAt(x, z)).toBeGreaterThan(0.2);
      for (const [bx, bz, br] of forest.blocks) expect(Math.hypot(bx - x, bz - z)).toBeGreaterThan(r + br + 0.4);
      for (const { at } of overheard.spots) expect(Math.hypot(at[0] - x, at[1] - z)).toBeGreaterThan(1);
    }
  });
  // One by one, because finding a way takes long on a busy machine.
  it.each([...leafPlaces.map(({ at, where }) => [where.en, at] as const), ...overheard.spots.map(({ id, at }) => [id, at] as const)])('blocks no way to %s', (_, [x, z]) => {
    const end = findPath(start, { x, z }).at(-1)!;
    expect(Math.hypot(end.x - x, end.z - z)).toBeLessThan(0.5);
  });
});

/** What was written into the diary, one after the other. */
const after = (...events: [id: string, how: State, at: number][]): Progress =>
  events.reduce((progress, [id, how, at]) => recordEvent(progress, promiseEvent(id), how, at), emptyProgress());
const LANTERN = 'maya-lantern';
const SONG = 'maya-song-sheets';

describe('who stops you after a meeting', () => {
  const always = () => 0;
  const asked = (progress: Progress, now = NOW) => {
    const random = seeded(5);
    let first = true;
    const found = new Set<string>();
    for (let i = 0; i < 200; i++) {
      first = true;
      const one = pickRequest(progress, now, () => (first ? ((first = false), 0) : random()));
      if (one) found.add(one.id);
    }
    return [...found].sort();
  };

  it('is sometimes nobody, and sometimes anybody', () => {
    expect(pickRequest(emptyProgress(), NOW, () => 0.9)).toBeNull();
    expect(pickRequest(emptyProgress(), NOW, always)).not.toBeNull();
    expect(asked(emptyProgress())).toEqual(requests.map((one) => one.id).sort());
  });

  it.each(['firm', 'loose', 'moved'] as const)('is nobody you owe something: %s', (how) => {
    const found = asked(after([LANTERN, how, NOW - 90 * DAY]));
    expect(found).toHaveLength(4);
    expect(found.filter((id) => findRequest(id).who === 'maya')).toEqual([]);
  });

  it('is nobody who has just had an answer; later they want something else', () => {
    const progress = after([LANTERN, 'declined', NOW]);
    expect(asked(progress, NOW + HOUR)).not.toContain(SONG);
    expect(asked(progress, NOW + DAY)).toContain(SONG);
    expect(asked(progress, NOW + DAY)).not.toContain(LANTERN);
  });

  it('asks for the same thing again only when there is nothing new, and after a week', () => {
    const all = after(...requests.map(({ id }, i): [string, State, number] => [id, 'kept', NOW + i * HOUR]));
    expect(asked(all, NOW + 3 * DAY)).toEqual([]);
    expect(asked(all, NOW + 9 * DAY)).toEqual([requests[0].id]);
  });

  it('still asks after the clock was set back', () => {
    expect(asked(after([LANTERN, 'kept', NOW + 400 * DAY]))).toContain(SONG);
  });
});

describe('what you owe', () => {
  it('is read from the diary, the oldest first', () => {
    const progress = after([LANTERN, 'loose', NOW], ['helen-stamp', 'firm', NOW - DAY], ['victor-honey', 'kept', NOW]);
    expect(openPromises(progress).map(({ request, knot }) => [request.id, knot])).toEqual([['helen-stamp', 'firm'], [LANTERN, 'loose']]);
    expect(thingAt(progress, 'greta')!.id).toBe('helen-stamp');
    expect(thingAt(progress, 'pip')).toBeNull();
    expect(hasAnswered(progress)).toBe(true);
    expect(hasAnswered(emptyProgress())).toBe(false);
  });

  it('is nothing for states and promises we do not know, and survives a file', () => {
    const strange = recordEvent(recordEvent(emptyProgress(), promiseEvent(LANTERN), 'something-new', NOW), 'promise-of-the-future', 'firm', NOW);
    expect(openPromises(strange)).toEqual([]);
    expect(raise(strange, NOW + DAY)).toBeNull();
    const progress = after([LANTERN, 'moved', NOW]);
    expect(knotOf(parseProgress(JSON.stringify(progress))!, LANTERN)).toBe('moved');
  });
});

describe('when it comes back', () => {
  it.each([
    ['firm', 7, 9, 'due'],
    ['loose', 11, 13, 'due'],
    ['moved', 17, 19, 'last'],
  ] as const)('%s waits %i hours, not %i', (how, early, late, kind) => {
    const progress = after([LANTERN, how, NOW]);
    expect(raise(progress, NOW + early * HOUR)).toBeNull();
    expect(raise(progress, NOW + late * HOUR)).toEqual({ id: LANTERN, kind, knot: how });
  });

  it('is at once if the clock was set back, and no joke about a month', () => {
    expect(raise(after([LANTERN, 'firm', NOW + 90 * DAY]), NOW)).toEqual({ id: LANTERN, kind: 'due', knot: 'firm' });
  });

  it.each(['firm', 'loose', 'moved'] as const)('is only a joke after a month: %s', (how) => {
    const progress = after([LANTERN, how, NOW]);
    expect(raise(progress, NOW + 29 * DAY)!.kind).not.toBe('lapsed');
    const matter = raise(progress, NOW + 31 * DAY)!;
    expect(matter).toMatchObject({ kind: 'lapsed' });
    expect(openingOf(matter)).toBe(findRequest(LANTERN).late.say);
    expect(waysOf(matter)).toEqual([]);
    expect(raise(recordEvent(progress, promiseEvent(LANTERN), 'lapsed', NOW + 31 * DAY), NOW + 32 * DAY)).toBeNull();
  });

  it('is one thing at a time: the oldest first, and kind words last', () => {
    const progress = after(['victor-honey', 'kept', NOW - DAY], [LANTERN, 'loose', NOW], ['helen-stamp', 'firm', NOW + HOUR]);
    expect(raise(progress, NOW + DAY)!.id).toBe(LANTERN);
    const next = recordEvent(progress, promiseEvent(LANTERN), 'broken', NOW + DAY);
    expect(raise(next, NOW + DAY)!.id).toBe('helen-stamp');
    expect(raise(recordEvent(next, promiseEvent('helen-stamp'), 'admitted', NOW + DAY), NOW + DAY)).toEqual({ id: 'victor-honey', kind: 'warm', knot: null });
  });

  it('is a warm word once for every time you kept it', () => {
    const kept = after([LANTERN, 'kept', NOW]);
    expect(raise(kept, NOW + HOUR)).toBeNull();
    expect(raise(kept, NOW + DAY)).toMatchObject({ kind: 'warm' });
    const told = recordEvent(kept, warmEvent(LANTERN), 'told', NOW + DAY);
    expect(raise(told, NOW + 2 * DAY)).toBeNull();
    const again = recordEvent(told, promiseEvent(LANTERN), 'kept', NOW + 9 * DAY);
    expect(raise(again, NOW + 10 * DAY)).toMatchObject({ kind: 'warm' });
  });

  it.each(['declined', 'broken', 'admitted', 'lapsed'] as const)('is never, once it is over: %s', (how) => {
    expect(raise(after([LANTERN, how, NOW]), NOW + 90 * DAY)).toBeNull();
  });
});

describe('what your words do', () => {
  const leads = (matter: Matter) => Object.fromEntries(waysOf(matter).map(({ id, leads }) => [id, leads]));

  it('is what they mean, also by accident', () => {
    expect(leads({ id: LANTERN, kind: 'ask', knot: null })).toEqual({ firm: 'firm', loose: 'loose', no: 'declined', trap: 'firm' });
    expect(leads({ id: SONG, kind: 'ask', knot: null })).toEqual({ firm: 'firm', loose: 'loose', no: 'declined', trap: 'declined' });
  });

  it('moves the date once, and after that there is only the truth', () => {
    expect(leads({ id: LANTERN, kind: 'due', knot: 'loose' })).toEqual({ 'ask-time': 'moved', honest: 'moved', bad: 'broken' });
    expect(leads({ id: LANTERN, kind: 'last', knot: 'moved' })).toEqual({ admit: 'admitted', again: 'broken', bad: 'broken' });
  });

  it('hurts less if you never gave your word', () => {
    for (const { id } of requests) {
      const matters = (['firm', 'loose'] as const).map((knot): Matter => ({ id, kind: 'due', knot }));
      const [firm, loose] = matters.map((matter) => waysOf(matter).find((way) => way.id === 'bad')!);
      expect(firm.reaction).not.toEqual(loose.reaction);
      expect(openingOf(matters[0])).not.toEqual(openingOf(matters[1]));
      expect(feelingOf(matters[0], null)!).toBeLessThan(feelingOf(matters[1], null)!);
      expect(feelingOf(matters[0], firm)!).toBeLessThan(feelingOf(matters[1], loose)!);
    }
    expect(feelingOf({ id: LANTERN, kind: 'ask', knot: null }, null)).toBeNull();
  });
});
