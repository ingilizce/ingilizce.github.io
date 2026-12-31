import { describe, expect, it } from 'vitest';
import folkJson from '../content/forest-folk.json';
import roadmapJson from '../content/roadmap.json';
import keywordsJson from '../content/keywords.json';
import leafPlacesJson from '../content/leaf-places.json';
import forest from '../scenes/forest.json';
import { canStep, findPath } from '../scenes/walk';
import { address, callsYou, MAX_NAME } from './name';
import { puzzleOf } from './practice';
import { folkSchema, keywordsSchema, leafPlacesSchema, roadmapSchema, situationSchema } from './schema';

const files = import.meta.glob<unknown>('../content/situations/*.json', {
  eager: true,
  import: 'default',
});
const scenes = Object.values(import.meta.glob<unknown>('../content/scenes/*.json', { eager: true, import: 'default' }));
const situations = Object.entries(files).map(([path, data]) => ({
  file: path.split('/').at(-1)!.replace('.json', ''),
  data,
}));

/** Case and punctuation don't make two answers different. */
const plain = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}' ]/gu, '')
    .trim();
/** The longest a line can get on the screen. */
const lengthOf = (text: string) => address(text, 'M'.repeat(MAX_NAME)).length;
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);

it('finds at least one situation', () => {
  expect(situations.length).toBeGreaterThan(0);
});

describe.each(situations)('situation $file', ({ file, data }) => {
  const situation = situationSchema.parse(data);
  const castIds = situation.cast.map((member) => member.id);

  it('is named after its id', () => {
    expect(situation.id).toBe(file);
  });

  it('has unique cast and phrase ids', () => {
    expectUnique(castIds);
    expectUnique(situation.phrases.map((phrase) => phrase.id));
  });

  it('puts one person in each seat', () => {
    expectUnique(situation.cast.map((member) => member.seat));
  });

  describe.each(situation.phrases)('$id', (phrase) => {
    it('is cut into chunks that rebuild it', () => {
      expect(phrase.chunks.join(' ')).toBe(phrase.text);
    });

    it('has no two tiles that look the same', () => {
      expectUnique([...phrase.chunks, ...phrase.decoys].map(plain));
    });

    it('is cued by people in the cast', () => {
      for (const cue of phrase.cues) expect(castIds).toContain(cue.speaker);
    });

    it('has no two options that look the same', () => {
      expectUnique([phrase.text, ...phrase.traps.map((trap) => trap.text)].map(plain));
      expectUnique([phrase.meaning.text, ...phrase.meaning.wrong.map((w) => w.text)].map(plain));
    });

    it('fits in a subtitle', () => {
      for (const { line, reaction } of phrase.cues) {
        expect(lengthOf(line.en)).toBeLessThanOrEqual(90);
        expect(lengthOf(line.tr)).toBeLessThanOrEqual(90);
        expect(lengthOf(reaction.en)).toBeLessThanOrEqual(70);
        expect(lengthOf(reaction.tr)).toBeLessThanOrEqual(70);
      }
      for (const { reaction } of phrase.traps) {
        expect(lengthOf(reaction.en)).toBeLessThanOrEqual(70);
        expect(lengthOf(reaction.tr)).toBeLessThanOrEqual(70);
      }
    });
  });
});

describe('all situations together', () => {
  const all = situations.map(({ data }) => situationSchema.parse(data));

  it('never share a phrase id, because saved progress is kept by phrase', () => {
    expectUnique(all.flatMap((situation) => situation.phrases.map((phrase) => phrase.id)));
  });

  it('seat the same people, because the forest has one table', () => {
    for (const { cast } of all) expect(cast).toEqual(all[0].cast);
  });
});

describe('forest folk', () => {
  const folk = folkSchema.parse(folkJson);

  it('has unique ids, also next to the ids of any cast', () => {
    const cast = situations.flatMap(({ data }) => situationSchema.parse(data).cast.map((member) => member.id));
    expectUnique([...folk.map((one) => one.id), ...new Set(cast)]);
  });

  it('gives everybody a place in the forest', () => {
    for (const { animal } of folk) expect(forest.folk).toHaveProperty(animal);
  });

  it('fits in a speech bubble', () => {
    for (const { en, tr } of folk.flatMap((one) => one.lines)) {
      expect(lengthOf(en)).toBeLessThanOrEqual(120);
      expect(lengthOf(tr)).toBeLessThanOrEqual(120);
    }
  });
});

describe('keywords', () => {
  const keywords = keywordsSchema.parse(keywordsJson);
  const ids = keywords.map((one) => one.id);
  const folkIds = folkSchema.parse(folkJson).map((one) => one.id);

  it('has unique ids and words', () => {
    expectUnique(ids);
    expectUnique(keywords.map((one) => one.text));
  });

  describe.each(keywords)('$id', (word) => {
    const { id, uses } = word;

    it('can be practised with every neighbour, against other words', () => {
      expect(uses.map((use) => use.who).sort()).toEqual([...folkIds].sort());
      for (const { rivals } of uses) {
        expectUnique([id, ...rivals]);
        for (const rival of rivals) expect(ids).toContain(rival);
      }
    });

    it('can be put back into its example, in one order only', () => {
      const { before, after, parts, glue, decoys } = puzzleOf(word);
      expect(before + parts.join(glue) + after).toBe(word.example);
      expect(word.example.split(parts.join(glue))).toHaveLength(2);
      expectUnique([...parts, ...decoys]);
    });

    it('fits in a speech bubble', () => {
      for (const { line, reaction } of uses) for (const said of [line, reaction]) for (const text of [said.en, said.tr]) expect(text.length).toBeLessThanOrEqual(90);
    });
  });
});

describe('places for leaves', () => {
  const places = leafPlacesSchema.parse(leafPlacesJson);

  it('have a hint of their own', () => {
    for (const language of ['en', 'tr'] as const) expectUnique(places.map(({ where }) => where[language]));
  });

  it.each(places)('$where.en: one can walk there, away from the people', (place) => {
    const [x, z] = place.at;
    expect(canStep({ x, z }, x, z)).toBe(true);
    const end = findPath({ x: forest.spawn[0], z: forest.spawn[1] }, { x, z }).at(-1)!;
    expect(Math.hypot(end.x - x, end.z - z)).toBeLessThan(0.5);
    for (const [px, pz] of [forest.clearing, ...Object.values(forest.folk)]) expect(Math.hypot(px - x, pz - z)).toBeGreaterThan(3);
    for (const other of places) if (other !== place) expect(Math.hypot(other.at[0] - x, other.at[1] - z)).toBeGreaterThan(3);
  });
});

describe('roadmap', () => {
  const { tracks } = roadmapSchema.parse(roadmapJson);
  const stops = tracks.flatMap((track) => track.stops);

  it('has unique track and stop ids', () => {
    expectUnique(tracks.map((track) => track.id));
    expectUnique(stops.map((stop) => stop.id));
  });

  it('only points to situations that exist', () => {
    const known = situations.map(({ file }) => file);
    for (const { situation } of stops) if (situation) expect(known).toContain(situation);
  });
});

describe('your name', () => {
  /** Every text in a file, with the path to it. */
  const textsOf = (value: unknown, path = ''): [string, string][] =>
    typeof value === 'string' ? [[path, value]] : Object.entries(value ?? {}).flatMap(([key, one]) => textsOf(one, `${path}/${key}`));
  const said = [...situations.map(({ data }) => data), folkJson, keywordsJson, ...scenes].flatMap((data) => textsOf(data)).filter(([, text]) => /[{}]/.test(text));

  it('is said only by the others, once in a line, after a comma', () => {
    expect(said.length).toBeGreaterThan(0);
    for (const [path, text] of said) {
      expect(path).toMatch(/\/cues\/\d+\/(line|reaction)\/(en|tr)$|\/traps\/\d+\/reaction\/(en|tr)$|\/say\/(en|tr)$|^\/\d+\/lines\/\d+\/(en|tr)$/);
      expect(callsYou(text)).toBe(true);
      expect(address(text, '')).not.toMatch(/[{}]/);
    }
  });

  it('is said in both languages or in neither', () => {
    const linesIn = (language: string) => said.filter(([path]) => path.endsWith(`/${language}`)).map(([path]) => path.slice(0, -3));
    expect(linesIn('en')).toEqual(linesIn('tr'));
  });
});

/** Saved progress counts what you know about these exact words, whatever story is told around them. */
it('keeps the phrases of the first meeting word for word', () => {
  const { phrases } = situationSchema.parse(situations.find(({ file }) => file === 'meeting-disagree')!.data);
  expect(Object.fromEntries(phrases.map(({ id, text }) => [id, text]))).toEqual({
    'not-sure-i-agree': "I'm not sure I agree with that.",
    'see-your-point': "I see your point, but I'm worried about the timing.",
    'up-to-a-point': "I agree with that, but only up to a point.",
    'what-if-we-started': "What if we started with a small group of users?",
    'take-another-look': "Could we take another look at the date?",
    'enough-time-for-testing': "That doesn't leave us enough time for testing.",
    'mind-if-i-push-back': "Do you mind if I push back on that?",
    'rather-not-commit': "I'd rather not commit to that just yet.",
    'thought-about-what-could-go-wrong': "Have we thought about what could go wrong?",
    'i-hear-you-but': "I hear you, but I still think we should wait.",
    'afraid-that-wont-work': "I'm afraid that won't work for my team.",
    'differently-but-your-call': "I'd do it differently, but it's your call.",
  });
});
