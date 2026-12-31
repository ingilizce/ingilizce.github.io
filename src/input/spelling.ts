/** Writing with the letters on the screen. Pure. */
import type { Gap } from '../game/recall';

const lettersIn = (text: string): string[] => text.match(/[\p{L}\p{N}]/gu) ?? [];
const holesIn = ({ text, isOpen }: Gap) => (isOpen ? 0 : text.split('_').length - 1);

/** What was typed into the holes of each word. */
const typedIn = (draft: string, gaps: Gap[]) => {
  const words = draft.trim().split(/\s+/);
  // The first letter of a word is not a hole.
  return gaps.map((gap, i) => lettersIn(words[i] ?? '').slice(1, 1 + holesIn(gap)));
};

/** The draft up to the first empty hole. What the round shows anyway need not be typed: first letters, signs and shown words. */
function written(typed: string[][], gaps: Gap[]): string {
  const words: string[] = [];
  for (const [i, { text, isOpen }] of gaps.entries()) {
    if (isOpen) {
      words.push(text);
      continue;
    }
    const letters = [...typed[i]];
    let word = '';
    for (const sign of text) {
      if (sign !== '_') word += sign;
      else if (letters.length) word += letters.shift();
      else return [...words, word].join(' ');
    }
    words.push(word);
  }
  return words.join(' ');
}

export const tidy = (draft: string, gaps: Gap[]) => written(typedIn(draft, gaps), gaps);

export function addLetter(draft: string, gaps: Gap[], letter: string): string {
  const typed = typedIn(draft, gaps);
  typed.find((letters, i) => letters.length < holesIn(gaps[i]))?.push(letter);
  return written(typed, gaps);
}

export function removeLetter(draft: string, gaps: Gap[]): string {
  const typed = typedIn(draft, gaps);
  typed.findLast((letters) => letters.length > 0)?.pop();
  return written(typed, gaps);
}

export const hasTyped = (draft: string, gaps: Gap[]) => typedIn(draft, gaps).some((letters) => letters.length > 0);

/** A name begins with a capital, and each part of it does. Turkish has two kinds of i. */
export const nameWith = (draft: string, letter: string) =>
  draft + (/(^|[ -])$/.test(draft) ? letter.toLocaleUpperCase('tr') : letter);
