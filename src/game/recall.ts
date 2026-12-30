/** Judges a phrase typed from memory, and gives hints. Pure. Kind about typing, but not about the grammar the phrase teaches. */
import recallJson from '../content/scenes/recall.json';
import { wordsOf, type Word } from './judge';
import type { RecallContent } from './recallSchema';
import type { Bilingual, Phrase } from './schema';

/** Your answer when you do not remember. */
export const NOTHING = '…';
/** What they say then. */
export const { silence }: RecallContent = recallJson;

export type Verdict = { correct: boolean; why: Bilingual; trap?: Phrase['traps'][number]; note?: Bilingual };

/** Shorter words are mostly grammar: "at" for "to", "meet" for "met". */
const LONG = 5;
/** A different last letter is another form of the word ("name", "names"; "worried", "worries"), not a slip. */
const FORMS = /[sdrnty]/;
/** English words one letter away from a word in our phrases. Whoever types one of these says something else. */
const OTHER_WORDS = new Set(
  `bitter butter batter cold cough fining funding greet halving hating healing hearing heaping heating lease locking looping looting
  minuet mourning paint pint print quiet quit quote rough shirt shoot shot shout skill smell sport stall stared starved stated
  stranger stringer simmer taming tasting texting thank thick thing though tiling tiring touch uses wording wring wrung`.split(/\s+/),
);

/** One letter too many, too few, wrong, or two swapped, in a word long enough to be sure which one was meant. */
export function isTypo(typed: string, word: string): boolean {
  // The first letter is on the screen.
  if (typed === word || word.length < LONG || typed[0] !== word[0] || OTHER_WORDS.has(typed)) return false;
  let from = 0;
  while (from < typed.length && typed[from] === word[from]) from++;
  let end = 0;
  while (end < Math.min(typed.length, word.length) - from && typed.at(-1 - end) === word.at(-1 - end)) end++;
  const a = typed.slice(from, typed.length - end);
  const b = word.slice(from, word.length - end);
  if (a.length === 2 && b.length === 2) return a[0] === b[1] && a[1] === b[0];
  if (a.length > 1 || b.length > 1) return false;
  return end > 0 || !FORMS.test(a + b);
}

/** One plain word, and the written word it is part of. */
type Token = { part: string; word: Word; isFirst: boolean };
const tokensOf = (words: Word[]): Token[] =>
  words.flatMap((word) => word.parts.map((part, i) => ({ part, word, isFirst: i === 0 })));

const bare = ({ text }: Word) => text.toLowerCase().replaceAll("'", '');

/** The words of the answer. "im", "dont" and "do'nt" get their apostrophe back where the target has one in that word. */
function mend(answer: string, target: Word[]): Word[] {
  const short = new Map(target.filter(({ text }) => text.includes("'")).map((word) => [bare(word), word.text]));
  return wordsOf(wordsOf(answer).map((word) => short.get(bare(word)) ?? word.text).join(' '));
}

/** The words of both, side by side. */
function compare(answer: string, target: string) {
  const words = wordsOf(target);
  const [mine, theirs] = [tokensOf(mend(answer, words)), tokensOf(words)];
  const wrong = theirs.filter(({ part }, i) => mine[i]?.part !== part);
  const isSame = mine.length === theirs.length && wrong.length === 0;
  const [slip] = wrong;
  const typo = mine.length === theirs.length && wrong.length === 1 && isTypo(mine[theirs.indexOf(slip)].part, slip.part) ? slip.word.text : null;
  return { mine, theirs, isSame, typo };
}

/** The first place where the answer leaves the phrase. */
function explain(mine: Token[], theirs: Token[]): Bilingual {
  const firstWhere = (isOff: (i: number) => boolean) => {
    for (let i = 0; i < Math.max(mine.length, theirs.length); i++) if (isOff(i)) return i;
    return -1;
  };
  // A slip of the finger is not the point, unless there is nothing else.
  const serious = firstWhere((i) => mine[i]?.part !== theirs[i]?.part && !(mine[i] && theirs[i] && isTypo(mine[i].part, theirs[i].part)));
  const i = serious >= 0 ? serious : firstWhere((i) => mine[i]?.part !== theirs[i]?.part);
  const [typed, right] = [mine[i], theirs[i]];
  const instead = (wrong: string, good: string): Bilingual => ({
    en: `The first difference: not “${wrong}”, but “${good}”.`,
    tr: `İlk fark burada: “${wrong}” değil, “${good}”.`,
  });

  // Inside a short form: "I" for "I'm", or the other way round.
  const isInside = (token?: Token) => !!token && !token.isFirst;
  if (isInside(typed) || isInside(right)) {
    const written = (mine: Token[], token: Token | undefined, other: Token | undefined) => {
      if (isInside(token)) return token!.word.text;
      const before = mine[i - 1].word.text;
      return token && token.part !== other?.part ? `${before} ${token.word.text}` : before;
    };
    return instead(written(mine, typed, theirs[i + 1]), written(theirs, right, mine[i + 1]));
  }
  const isMissing = !typed || typed.part === theirs[i + 1]?.part;
  const isExtra = !right || right.part === mine[i + 1]?.part;
  if (typed && right && isMissing && isExtra) {
    const pair = (a: Token, b: Token) => `${a.word.text} ${b.word.text}`.toLowerCase().replace(/\bi\b/g, 'I');
    return {
      en: `Look at the order: “${pair(right, typed)}”, not “${pair(typed, right)}”.`,
      tr: `Sıraya dikkat: “${pair(typed, right)}” değil, “${pair(right, typed)}”.`,
    };
  }
  if (isMissing) {
    const before = mine[i - 1]?.word.text;
    return before
      ? { en: `“${right.word.text}” is missing after “${before}”.`, tr: `“${before}” kelimesinden sonra “${right.word.text}” eksik.` }
      : { en: `“${right.word.text}” is missing at the start.`, tr: `Baştaki “${right.word.text}” eksik.` };
  }
  if (isExtra) return { en: `“${typed.word.text}” does not belong here.`, tr: `“${typed.word.text}” burada fazla.` };
  return instead(typed.word.text, right.word.text);
}

export function judgeRecall(answer: string, phrase: Phrase): Verdict {
  const said = compare(answer, phrase.text);
  if (said.isSame) return { correct: true, why: phrase.use };
  const trapWith = (fits: (text: string) => boolean): Verdict | null => {
    const trap = phrase.traps.find(({ text }) => fits(text));
    return trap ? { correct: false, why: trap.why, trap } : null;
  };
  // A known mistake comes before a kind guess.
  const known = trapWith((text) => compare(answer, text).isSame);
  if (known) return known;
  if (said.typo) {
    const note = { en: `A small slip in the spelling: “${said.typo}”.`, tr: `Küçük bir yazım hatası var, doğrusu “${said.typo}”.` };
    return { correct: true, why: phrase.use, note };
  }
  return trapWith((text) => compare(answer, text).typo !== null) ?? { correct: false, why: explain(said.mine, said.theirs) };
}

/** What stands for one word on the screen: all of it, or its first letter and a stroke for each other one. */
export type Gap = { text: string; isOpen: boolean; letters: number };

const lettersIn = (word: string) => word.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
const writtenIn = (text: string) => text.split(/\s+/);

export const gapsOf = (text: string, revealed: number[]): Gap[] =>
  writtenIn(text).map((word, i) => {
    const letters = lettersIn(word);
    const isOpen = revealed.includes(i) || letters === 1;
    let isFirst = true;
    const hide = (letter: string) => {
      if (!isFirst) return '_';
      isFirst = false;
      return letter;
    };
    return { text: isOpen ? word : word.replace(/[\p{L}\p{N}]/gu, hide), isOpen, letters };
  });

/** The next word to show: the first one still hidden from where the draft leaves the phrase. Null when all are shown. */
export function nextHint(draft: string, text: string, revealed: number[]): number | null {
  const { mine, theirs } = compare(draft, text);
  const off = theirs.findIndex(({ part }, i) => mine[i]?.part !== part);
  const words = [...new Set(theirs.map(({ word }) => word))];
  const from = off < 0 ? 0 : words.indexOf(theirs[off].word);
  const hidden = gapsOf(text, revealed).flatMap(({ isOpen }, i) => (isOpen ? [] : [i]));
  return hidden.find((i) => i >= from) ?? hidden[0] ?? null;
}

/** With half of the hidden words shown, the phrase was read, not remembered. */
export const isRemembered = (text: string, revealed: number[]) =>
  revealed.length * 2 < gapsOf(text, []).filter(({ isOpen }) => !isOpen).length;
