/** Which keywords lie in the forest, and where. When one is taken, another grows. Pure: chance and time come from outside. */
import placesJson from '../content/leaf-places.json';
import { keywords } from './content';
import { C2_FROM, levelOf } from './level';
import { mostNeeded } from './practice';
import type { Keyword, LeafPlace } from './schema';
import type { Progress } from './types';

export const places = placesJson as unknown as LeafPlace[];

/** A keyword on a leaf, and the index of its place. */
export type Leaf = { word: string; place: number };

/** Each type of keyword has leaves of its own colour, in the forest and on the cards: six hues that stay apart from each other and from the grass. */
export const COLOURS: Record<Keyword['kind'], string> = {
  business: '#f2b91f',
  phrasal: '#ee6a4a',
  link: '#f58cb8',
  word: '#3fc7a4',
  idiom: '#b774e8',
  concept: '#5c9cf5',
};

/** So many lie in the forest at any time. */
export const LEAVES = 16;
/** A new leaf grows at least so many metres from the one you took: a short walk, and never into your hand. */
const APART = 7;
/** It takes one of so many free places that are nearest, so there is always something close by. */
const CHOICE = 3;

/** The next keyword to grow: a new one as long as there are any, then those you know least. Those in `out` are taken. */
function nextWord(progress: Progress, out: Set<string>, now: number): string | null {
  const free = keywords.filter(({ id }) => !out.has(id));
  const fresh = free.filter(({ id }) => !progress.keywords[id]);
  const fitting = levelOf(progress) < C2_FROM ? fresh.filter(({ level }) => level !== 'C2') : fresh;
  return (fitting[0] ?? fresh[0] ?? mostNeeded(free, progress, now)[0])?.id ?? null;
}

function nextPlace(leaves: Leaf[], from: number | null, random: () => number): number {
  const free = places.map((_, i) => i).filter((i) => !leaves.some(({ place }) => place === i));
  if (from === null) return free[Math.floor(random() * free.length)];
  const [x, z] = places[from].at;
  const far = (i: number) => Math.hypot(places[i].at[0] - x, places[i].at[1] - z);
  const near = free.filter((i) => far(i) >= APART).sort((a, b) => far(a) - far(b));
  return near[Math.floor(random() * Math.min(CHOICE, near.length))] ?? free[0];
}

/**
 * The leaves in the forest after something has changed. Leaves stay where they are; those whose keyword you already
 * have go, unless they have come back for practice. `taken` is the one you have just kept.
 */
export function grow(leaves: Leaf[], progress: Progress, now: number, random: () => number, taken: Leaf | null = null): Leaf[] {
  const isNew = ({ id }: { id: string }) => !progress.keywords[id];
  // Words that come back only have the leaves that new ones leave over.
  let room = LEAVES - keywords.filter(isNew).length;
  const next = leaves.filter(({ word }) => word !== taken?.word && (isNew({ id: word }) || room-- > 0));
  while (next.length < LEAVES) {
    const word = nextWord(progress, new Set([...next.map((leaf) => leaf.word), ...(taken ? [taken.word] : [])]), now);
    if (!word) break;
    next.push({ word, place: nextPlace(next, taken?.place ?? null, random) });
  }
  return next;
}
