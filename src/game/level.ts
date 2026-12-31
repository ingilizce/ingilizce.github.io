/** Your level at the company. It is worked out from the progress and never saved, and it never falls. Pure. */
import type { Bilingual } from './schema';
import type { PhraseProgress, Progress } from './types';

/** So many steps lead from each level to the next: one for every leaf on the rack. */
export const STEPS = 12;
/** What is right for the fourth time brings nothing new, so nobody climbs by repeating one easy word. */
const ENOUGH = 3;
/** From this level on, C2 words grow in the forest, too. */
export const C2_FROM = 3;

/** The title you have from each level on. */
const TITLES: [number, Bilingual][] = [
  [1, { en: 'Intern', tr: 'Stajyer' }],
  [3, { en: 'Assistant', tr: 'Asistan' }],
  [5, { en: 'Specialist', tr: 'Uzman' }],
  [8, { en: 'Senior specialist', tr: 'Kıdemli uzman' }],
  [12, { en: 'Team lead', tr: 'Takım lideri' }],
  [16, { en: 'Manager', tr: 'Müdür' }],
  [20, { en: 'Director', tr: 'Direktör' }],
  [24, { en: 'Legend', tr: 'Efsane' }],
];

/** Right answers only: a miss moves a phrase back, but not you. */
const right = ({ seen, missed }: PhraseProgress) => Math.min(seen - missed, ENOUGH);

/** One for each leaf you keep, and one for each of the first three times you use a keyword or a phrase well. */
export function stepsOf({ keywords, phrases }: Progress) {
  const words = Object.values(keywords);
  return words.length + [...words, ...Object.values(phrases)].reduce((sum, one) => sum + right(one), 0);
}

export const levelOf = (progress: Progress) => Math.floor(stepsOf(progress) / STEPS) + 1;

/** Steps already taken towards the next level. */
export const stepsInLevel = (progress: Progress) => stepsOf(progress) % STEPS;

export const titleOf = (level: number): Bilingual => TITLES.findLast(([from]) => from <= level)![1];

/** Whether this very level brought a new title. */
export const isPromotion = (level: number) => TITLES.some(([from]) => from === level);
