/** Chooses which keyword to practise with a neighbour. Pure: chance and time come from outside. */
import { keywords } from './content';
import { isDue } from './progress';
import type { Bilingual, Keyword } from './schema';
import type { Progress } from './types';

export type Use = Keyword['uses'][number];

/** Your whole answer. */
export const fill = (use: Use, word: Keyword) => use.reply.replace('___', word.text);

/** From this box on, a phrase or a keyword has been right on several different days. */
export const KNOWN = 3;

/** Found keywords, the one that needs practice most first. */
export function mostNeeded(found: Keyword[], progress: Progress, now: number): Keyword[] {
  const saved = (word: Keyword) => progress.keywords[word.id];
  const rest = (word: Keyword) => (isDue(saved(word), now) ? 0 : 1);
  return found.toSorted(
    (a, b) => rest(a) - rest(b) || saved(a).box - saved(b).box || saved(a).seen - saved(b).seen || saved(a).lastSeen - saved(b).lastSeen,
  );
}

/** The found keyword that needs practice most, or null before the first find. Never the last one again if there is another. */
export function pickKeyword(progress: Progress, now: number, last: string | null): Keyword | null {
  const found = keywords.filter(({ id }) => progress.keywords[id]);
  const others = found.filter((word) => word.id !== last);
  return mostNeeded(others.length ? others : found, progress, now)[0] ?? null;
}

/** The example with a hole where the keyword was, and the pieces that fill it, in order. */
export function puzzleOf({ example, build, decoys }: Keyword) {
  const [before, after] = example.split(build.replaceAll('·', ''));
  return { before, after, parts: build.split(/[ ·]/), glue: build.includes(' ') ? ' ' : '', decoys };
}

/** The keyword and its two rivals, in any order. */
export function optionsFor(word: Keyword, use: Use, random: () => number): string[] {
  const options = [...use.rivals];
  options.splice(Math.floor(random() * 3), 0, word.id);
  return options;
}

/** Why the chosen keyword was wrong: what it really means. */
export const explain = (chosen: Keyword): Bilingual => ({
  en: `“${chosen.text}” does not fit here. What it means: ${chosen.meaning.en}`,
  tr: `“${chosen.text}” buraya uymuyor. Anlamı: ${chosen.meaning.tr}`,
});
