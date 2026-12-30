import { describe, expect, it } from 'vitest';
import storyJson from '../content/scenes/story-launch.json';
import { findSituation } from './content';
import { matches } from './judge';
import { address, MAX_NAME } from './name';
import { findStory, endingOf, longestFrom, onTable, takeTurn, tellEnding, turnOf } from './story';
import { storySchema, type Facts, type StoryOption, type When } from './storySchema';
import type { Mood } from './types';

const story = storySchema.parse(storyJson);
const situation = findSituation(story.situation)!;
const people = situation.cast.map((member) => member.id);
const phraseIds = situation.phrases.map((phrase) => phrase.id);

type Way = { turns: string[]; options: StoryOption[]; facts: Facts; moods: Record<string, Mood>; lines: Set<string> };
/** Every way through the meeting. A loop would never end, so it stops there. */
function walk(): Way[] {
  const done: Way[] = [];
  const go = (id: string, way: Way) => {
    if (way.turns.length > 12) throw new Error(`too long: ${way.turns.join(' > ')}`);
    const turn = turnOf(story, id);
    if (!turn) throw new Error(`${way.turns.at(-1)} leads to ${id}, which does not exist`);
    for (const option of turn.options) {
      const { moods, facts, next } = takeTurn(turn, option, way.facts, way.moods);
      const after = { ...way, turns: [...way.turns, id], options: [...way.options, option], facts, moods };
      if (next) go(next, after);
      else done.push(after);
    }
  };
  go(story.start.turn, { turns: [], options: [], facts: story.start.facts, moods: Object.fromEntries(people.map((id) => [id, 0 as Mood])), lines: new Set() });
  return done;
}
const ways = walk();
const endOf = ({ facts, moods }: Way) => endingOf(story, facts, moods).id;
const kindOf = (option: StoryOption) => ('trap' in option ? option.trap : 'phrase' in option && !option.costly ? 'good' : 'costly');
const always = (kinds: string[]) => ways.filter(({ options }) => options.every((option) => kinds.includes(kindOf(option))));

describe('the graph', () => {
  it('is named after its file and found by its situation', () => {
    expect(story.id).toBe('story-launch');
    expect(findStory(story.situation)?.id).toBe(story.id);
    expect(findStory('greetings')).toBeNull();
  });

  it('has unique ids', () => {
    for (const list of [story.turns, story.endings]) expect(new Set(list.map(({ id }) => id)).size).toBe(list.length);
  });

  it('reaches every turn, and every way ends after 5 to 7 answers', () => {
    expect([...new Set(ways.flatMap((way) => way.turns))].sort()).toEqual(story.turns.map((turn) => turn.id).sort());
    const lengths = ways.map((way) => way.turns.length);
    expect(Math.min(...lengths)).toBeGreaterThanOrEqual(5);
    expect(Math.max(...lengths)).toBeLessThanOrEqual(7);
    expect(longestFrom(story, story.start.turn)).toBe(Math.max(...lengths));
  });

  it('never asks for the same phrase twice in one meeting', () => {
    for (const { turns } of ways) {
      const asked = turns.map((id) => turnOf(story, id).options.find((option) => kindOf(option) === 'good')!).map((option) => 'phrase' in option && option.phrase);
      expect(new Set(asked).size).toBe(asked.length);
    }
  });

  it('is said by people in the cast, who also keep their moods', () => {
    for (const { speaker, options } of story.turns) {
      expect(people).toContain(speaker);
      for (const option of options) for (const id of Object.keys(option.moods ?? {})) expect(people).toContain(id);
    }
  });

  it('says every line and every last sentence on some way', () => {
    const said = new Set<unknown>();
    for (const way of ways) {
      let facts = story.start.facts;
      way.turns.forEach((id, i) => {
        const turn = turnOf(story, id);
        said.add(turn.lines.find((line) => fits(line.when, facts)));
        facts = { ...facts, ...way.options[i].changes };
      });
      const text = tellEnding(story, way.facts, way.moods).en;
      for (const one of [...story.echoes, ...story.endings.flatMap((ending) => ending.notes)]) if (text.includes(one.en)) said.add(one);
    }
    const all = [...story.turns.flatMap((turn) => turn.lines), ...story.echoes, ...story.endings.flatMap((ending) => ending.notes)];
    expect(all.filter((one) => !said.has(one))).toEqual([]);
  });

  it('ends its lists of conditions with one that always fits', () => {
    const last = [...story.turns.flatMap(({ lines, next }) => (next ? [lines.at(-1), next.at(-1)] : [lines.at(-1)])), story.endings.at(-1)];
    for (const one of last) expect(one?.when).toBeUndefined();
  });

  it('only asks about facts that can be true, and shows every value on the table in words', () => {
    const known: Record<string, Set<string>> = { room: new Set(['angry', 'calm']) };
    for (const change of [story.start.facts, ...story.turns.flatMap((turn) => turn.options.map((option) => option.changes ?? {}))])
      for (const [name, value] of Object.entries(change)) (known[name] ??= new Set()).add(value);
    const asked = [...story.turns.flatMap(({ lines, next }) => [...lines, ...(next ?? [])]), ...story.echoes, ...story.endings, ...story.endings.flatMap((ending) => ending.notes)];
    for (const { when } of asked)
      for (const one of [when ?? []].flat()) for (const [name, values] of Object.entries(one)) for (const value of [values].flat()) expect([...(known[name] ?? [])]).toContain(value);
    for (const [name, values] of Object.entries(story.table)) expect(Object.keys(values).sort()).toEqual([...known[name]].sort());
    for (const { facts } of ways) for (const { text } of onTable(story, facts)) expect(text).toBeDefined();
  });
});

/** A second, simple reading of the conditions. */
function fits(when: When, facts: Facts): boolean {
  if (!when) return true;
  if (Array.isArray(when)) return when.some((one) => fits(one, facts));
  return Object.keys(when).every((name) => (typeof when[name] === 'string' ? when[name] === facts[name] : when[name].includes(facts[name])));
}

describe('the answers', () => {
  describe.each(story.turns)('$id', ({ options }) => {
    it('are one best phrase, and two others that are not it', () => {
      expect(options.filter((option) => kindOf(option) === 'good')).toHaveLength(1);
      for (const option of options) if ('phrase' in option) expect(phraseIds).toContain(option.phrase);
      const texts = options.map((option) => ('phrase' in option ? situation.phrases.find((p) => p.id === option.phrase)!.text : 'say' in option ? option.say : option.text));
      texts.forEach((text, i) => texts.slice(i + 1).forEach((other) => expect(matches(text, other)).toBe(false)));
      for (const text of texts) expect(text.length).toBeLessThanOrEqual(75);
    });

    it('have a price when they are costly, and lead somewhere else than the best one', () => {
      const best = options.find((option) => kindOf(option) === 'good')!;
      for (const option of options) if (option !== best) expect([option.changes, option.moods, kindOf(option)]).not.toEqual([best.changes, best.moods, 'costly']);
    });
  });

  it('use at least ten of the twelve phrases', () => {
    const used = story.turns.flatMap(({ options }) => options.flatMap((option) => ('phrase' in option ? [option.phrase] : [])));
    expect(new Set(used).size).toBeGreaterThanOrEqual(10);
  });
});

describe('the texts', () => {
  const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
  const expectShort = (one: { en: string; tr: string }, limit: number) => {
    for (const text of [one.en, one.tr]) expect(lengthOf(text), text).toBeLessThanOrEqual(limit);
  };
  it('fit on the screen', () => {
    for (const { lines, options } of story.turns) {
      for (const { say } of lines) expectShort(say, 90);
      for (const { reaction, why } of options) {
        expectShort(reaction.say, 70);
        expectShort(why, 190);
      }
    }
    for (const { headline, story: told, place } of story.endings) {
      expectShort(headline, 32);
      expectShort(told, 240);
      expectShort(place, 110);
    }
    for (const one of [...story.echoes, ...story.endings.flatMap((ending) => ending.notes)]) expectShort(one, 90);
    for (const values of Object.values(story.table)) for (const text of Object.values(values)) expectShort(text, 36);
  });
});

describe('the endings', () => {
  it('can all be reached, none of them by almost every way', () => {
    const share = Object.fromEntries(story.endings.map(({ id }) => [id, ways.filter((way) => endOf(way) === id).length / ways.length]));
    for (const part of Object.values(share)) {
      expect(part).toBeGreaterThan(0.04);
      expect(part).toBeLessThan(0.6);
    }
  });

  it('are on time after only good answers, and never cancelled without a bad one', () => {
    expect(new Set(always(['good']).map(endOf))).toEqual(new Set(['on-time']));
    expect(always(['good', 'costly']).map(endOf)).not.toContain('cancelled');
    expect(always(['good', 'costly']).map(endOf)).toContain('tiny');
  });

  it('follow from what was decided', () => {
    for (const way of ways) {
      const { date, baskets, acorns } = way.facts;
      const id = endOf(way);
      if (id === 'on-time') expect(date !== 'april' && ['six', 'group'].includes(baskets) && acorns !== 'half' && acorns !== 'bare').toBe(true);
      if (id === 'tiny') expect(baskets).toBe('one');
      if (id === 'crooked') expect(date === 'april' || baskets === 'twelve' || acorns === 'half' || acorns === 'bare').toBe(true);
    }
  });

  it('give in to too soft answers without anger, and end the project after too many hard ones', () => {
    const soft = ways.filter(({ options }) => options.every((option) => kindOf(option) === 'too-weak' || option === turnOf(story, 'april-fixed').options[0]));
    for (const way of soft) expect(endOf(way)).not.toBe('cancelled');
    const hard = ways.filter(({ options }) => options.filter((option) => 'trap' in option && option.trap !== 'too-weak').length >= 4 && options.every((option) => 'trap' in option));
    expect(hard.length).toBeGreaterThan(0);
    for (const way of hard) expect(endOf(way)).toBe('cancelled');
  });
});
