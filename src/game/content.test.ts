import { describe, expect, it } from 'vitest';
import roadmapJson from '../content/roadmap.json';
import { roadmapSchema, situationSchema } from './schema';

const files = import.meta.glob<unknown>('../content/situations/*.json', {
  eager: true,
  import: 'default',
});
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
        expect(line.en.length).toBeLessThanOrEqual(90);
        expect(line.tr.length).toBeLessThanOrEqual(90);
        expect(reaction.en.length).toBeLessThanOrEqual(70);
        expect(reaction.tr.length).toBeLessThanOrEqual(70);
      }
      for (const { reaction } of phrase.traps) {
        expect(reaction.en.length).toBeLessThanOrEqual(70);
        expect(reaction.tr.length).toBeLessThanOrEqual(70);
      }
    });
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
