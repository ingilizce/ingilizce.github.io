/** Your keywords: finding them in the forest and using them with the neighbours. What you know is saved in game.ts. */
import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findKeyword } from '../game/content';
import { grow, places, type Leaf } from '../game/leaves';
import { levelOf } from '../game/level';
import { fill, optionsFor, pickKeyword, puzzleOf } from '../game/practice';
import type { Bilingual } from '../game/schema';
import { shuffle } from '../game/session';
import { useGame } from './game';

export type Practice = {
  word: string;
  /** Folk id. */
  who: string;
  /** Keyword ids to choose from. */
  options: string[];
  answer: string | null;
  /** The level this answer has lifted you to, if it did. */
  risen: number | null;
};

/**
 * A leaf in your hand: first you read its card, then you put the keyword back together. Only then is it yours.
 * A keyword that is already yours can come back on a leaf; then there is no card, and you put it together from memory.
 */
export type Find = {
  word: string;
  /** The pieces to choose from; null while you read the card. */
  pieces: string[] | null;
  /** How many are in their place. */
  placed: number;
  /** Pieces that did not fit in the present place. */
  refused: string[];
  /** Where the leaf lay, as an index of `places`; null if it was in none. */
  place: number | null;
  /** The keyword is already yours. */
  isAgain: boolean;
  /** Whether a piece has been refused at any point. */
  hasSlipped: boolean;
  /** The place where a new leaf has grown for this one, once it is yours. */
  grown: number | null;
  /** The level this leaf has lifted you to, if it did. */
  risen: number | null;
};

type WordsState = {
  /** What lies in the forest now. */
  leaves: Leaf[];
  find: Find | null;
  practice: Practice | null;
  /** A leaf you have just put back. It stays where it is until you have walked away from it. */
  left: string | null;

  /** Picks up a leaf: a keyword that is not yours yet, or one that has come back. */
  pickUp: (id: string) => void;
  /** From the card to its exercise, and from the finished exercise back to the walk. */
  goOn: () => void;
  place: (piece: string) => void;
  /** An unfinished leaf goes back to its place. */
  letGo: () => void;
  /** The same without walking away. */
  putBack: () => void;
  /** Starts with a neighbour, or goes on with the next keyword. Does nothing before the first find. */
  practise: (who: string) => void;
  answer: (id: string) => void;
  stop: () => void;
};

const progress = () => useGame.getState().progress;
/** The present level if it is higher than before, or else null. */
const risenFrom = (before: number) => (levelOf(progress()) > before ? levelOf(progress()) : null);
const piecesOf = (id: string) => {
  const { parts, decoys } = puzzleOf(findKeyword(id));
  return shuffle([...parts, ...decoys], Math.random);
};

export const useWords = create<WordsState>((set, get) => ({
  // The same on every visit until the progress has been read, because the page is prerendered.
  leaves: grow([], progress(), 0, () => 0),
  find: null,
  practice: null,
  left: null,

  pickUp: (id) => {
    const { find, leaves } = get();
    const leaf = leaves.find(({ word }) => word === id);
    const isAgain = !!progress().keywords[id];
    if ((isAgain && !leaf) || find?.word === id) return;
    set({
      find: { word: id, pieces: isAgain ? piecesOf(id) : null, placed: 0, refused: [], place: leaf?.place ?? null, isAgain, hasSlipped: false, grown: null, risen: null },
      practice: null,
    });
  },
  goOn: () => {
    const { find } = get();
    if (!find) return;
    if (isKept(find)) return set({ find: null });
    if (find.pieces) return;
    set({ find: { ...find, pieces: piecesOf(find.word) } });
  },
  place: (piece) => {
    const { find } = get();
    if (!find?.pieces?.includes(piece) || isKept(find)) return;
    const { parts } = puzzleOf(findKeyword(find.word));
    const at = parts.indexOf(piece);
    if ((at >= 0 && at < find.placed) || find.refused.includes(piece)) return;
    if (at !== find.placed) return set({ find: { ...find, refused: [...find.refused, piece], hasSlipped: true } });
    const next = { ...find, placed: find.placed + 1, refused: [] };
    if (!isKept(next)) return set({ find: next });
    const before = levelOf(progress());
    const old = get().leaves;
    // Right after reading its card, this proves little, so only a keyword that came back counts as an answer.
    if (find.isAgain) useGame.getState().answerKeyword(find.word, !find.hasSlipped);
    else useGame.getState().collectKeyword(find.word);
    const leaves = grow(old, progress(), Date.now(), Math.random, old.find(({ word }) => word === find.word));
    const grown = leaves.find(({ word }) => !old.some((leaf) => leaf.word === word));
    set({ leaves, find: { ...next, grown: grown?.place ?? null, risen: risenFrom(before) } });
  },
  letGo: () => {
    if (get().find) set({ find: null });
  },
  putBack: () => {
    const { find } = get();
    if (find) set({ find: null, left: find.word });
  },
  practise: (who) => {
    const { practice } = get();
    if (practice && !practice.answer) return;
    const word = pickKeyword(progress(), Date.now(), practice?.word ?? null);
    if (!word) return;
    const use = word.uses.find((one) => one.who === who)!;
    set({ find: null, practice: { word: word.id, who, options: optionsFor(word, use, Math.random), answer: null, risen: null } });
  },
  answer: (id) => {
    const { practice } = get();
    if (!practice || practice.answer || !practice.options.includes(id)) return;
    const before = levelOf(progress());
    useGame.getState().answerKeyword(practice.word, id === practice.word);
    set({ practice: { ...practice, answer: id, risen: risenFrom(before) } });
  },
  stop: () => {
    if (get().practice) set({ practice: null });
  },
}));

// Progress can also be read, imported or reset, or come from another tab.
useGame.subscribe((now, old) => {
  if (now.progress.keywords === old.progress.keywords) return;
  useWords.setState(({ leaves }) => ({ leaves: grow(leaves, now.progress, Date.now(), Math.random) }));
});

/** x and z of the place where the leaf in your hand lay. */
export const placeOfFind = ({ place }: Find) => (place === null ? null : places[place].at);

/** The keyword is whole again. */
export const isKept = ({ word, placed }: Find) => placed === puzzleOf(findKeyword(word)).parts.length;

/** Everything a practice shows and says. */
export function sceneOf({ word: id, who, answer }: Practice) {
  const word = findKeyword(id);
  const use = word.uses.find((one) => one.who === who)!;
  const isRight = answer === id;
  const confused: Bilingual = puzzled[id.length % puzzled.length];
  return { word, use, isRight, reply: fill(use, word), confused, reaction: isRight ? use.reaction : confused };
}
