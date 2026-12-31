import { expect, it } from 'vitest';
import { findSituation, roadmap } from '../game/content';
import { gapsOf } from '../game/recall';
import { addLetter, hasTyped, nameWith, removeLetter, tidy } from './spelling';

const PHRASE = "I'm afraid I see it differently.";
const type = (letters: string, gaps = gapsOf(PHRASE, []), from = tidy('', gaps)) => [...letters].reduce((draft, letter) => addLetter(draft, gaps, letter), from);

it('fills in only what is on the screen already', () => {
  expect(tidy('', gapsOf(PHRASE, []))).toBe("I'");
  expect(type('m')).toBe("I'm a");
  expect(type('mfraid')).toBe("I'm afraid I s");
  expect(type('mfraideetifferently')).toBe(PHRASE);
  // Nothing is left to fill.
  expect(type('mfraideetifferentlyxx')).toBe(PHRASE);
});

it('says nothing about a wrong letter', () => {
  expect(type('mxxxxx')).toBe("I'm axxxxx I s");
});

it('takes back one letter at a time', () => {
  const gaps = gapsOf(PHRASE, []);
  expect(removeLetter(type('mfraid'), gaps)).toBe("I'm afrai");
  expect(removeLetter(type('m'), gaps)).toBe("I'");
  expect(hasTyped(type('m'), gaps)).toBe(true);
  expect(hasTyped("I'", gaps)).toBe(false);
});

it('goes on after a hint, and after a keyboard', () => {
  expect(tidy(type('mfr'), gapsOf(PHRASE, [1]))).toBe("I'm afraid I s");
  expect(addLetter('im afraid i se', gapsOf(PHRASE, []), 'e')).toBe("I'm afraid I see i");
});

it('can write every phrase', () => {
  for (const { text } of roadmap.tracks.flatMap(({ stops }) => stops).flatMap(({ situation }) => findSituation(situation ?? '')?.phrases ?? [])) {
    const gaps = gapsOf(text, []);
    const letters = text.split(/\s+/).flatMap((word) => (word.match(/[\p{L}\p{N}]/gu) ?? []).slice(1));
    expect(letters.every((letter) => /[a-z]/i.test(letter)), text).toBe(true);
    expect(type(letters.join(''), gaps)).toBe(text);
  }
});

it('begins the parts of a name with a capital, as in Turkish', () => {
  expect(nameWith('', 'i')).toBe('İ');
  expect(nameWith('', 'ı')).toBe('I');
  expect(nameWith('İ', 'i')).toBe('İi');
  expect(nameWith('Ayşe ', 'n')).toBe('Ayşe N');
});
