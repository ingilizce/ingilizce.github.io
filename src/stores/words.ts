/** Your keywords: finding them in the forest and using them with the neighbours. What you know is saved in game.ts. */
import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findKeyword } from '../game/content';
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
};

/** A leaf in your hand: first you read its card, then you put the keyword back together. Only then is it yours. */
export type Find = {
  word: string;
  /** The pieces to choose from; null while you read the card. */
  pieces: string[] | null;
  /** How many are in their place. */
  placed: number;
  /** Pieces that did not fit in the present place. */
  refused: string[];
};

type WordsState = {
  find: Find | null;
  practice: Practice | null;
  /** A leaf you have just put back. It stays where it is until you have walked away from it. */
  left: string | null;

  /** Picks up a leaf that is not yours yet. */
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

export const useWords = create<WordsState>((set, get) => ({
  find: null,
  practice: null,
  left: null,

  pickUp: (id) => {
    if (useGame.getState().progress.keywords[id] || get().find?.word === id) return;
    set({ find: { word: id, pieces: null, placed: 0, refused: [] }, practice: null });
  },
  goOn: () => {
    const { find } = get();
    if (!find) return;
    if (isKept(find)) return set({ find: null });
    if (find.pieces) return;
    const { parts, decoys } = puzzleOf(findKeyword(find.word));
    set({ find: { ...find, pieces: shuffle([...parts, ...decoys], Math.random) } });
  },
  place: (piece) => {
    const { find } = get();
    if (!find?.pieces?.includes(piece) || isKept(find)) return;
    const { parts } = puzzleOf(findKeyword(find.word));
    const at = parts.indexOf(piece);
    if ((at >= 0 && at < find.placed) || find.refused.includes(piece)) return;
    if (at !== find.placed) return set({ find: { ...find, refused: [...find.refused, piece] } });
    const next = { ...find, placed: find.placed + 1, refused: [] };
    // Right after reading it, this proves little, so it does not count as an answer.
    if (isKept(next)) useGame.getState().collectKeyword(find.word);
    set({ find: next });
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
    const word = pickKeyword(useGame.getState().progress, Date.now(), practice?.word ?? null);
    if (!word) return;
    const use = word.uses.find((one) => one.who === who)!;
    set({ find: null, practice: { word: word.id, who, options: optionsFor(word, use, Math.random), answer: null } });
  },
  answer: (id) => {
    const { practice } = get();
    if (!practice || practice.answer || !practice.options.includes(id)) return;
    useGame.getState().answerKeyword(practice.word, id === practice.word);
    set({ practice: { ...practice, answer: id } });
  },
  stop: () => {
    if (get().practice) set({ practice: null });
  },
}));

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
