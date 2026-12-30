/** Your keywords: finding them in the forest and using them with the neighbours. What you know is saved in game.ts. */
import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findKeyword } from '../game/content';
import { fill, optionsFor, pickKeyword } from '../game/practice';
import type { Bilingual } from '../game/schema';
import { useGame } from './game';

export type Practice = {
  word: string;
  /** Folk id. */
  who: string;
  /** Keyword ids to choose from. */
  options: string[];
  answer: string | null;
};

type WordsState = {
  /** The keyword just found, while its card is open. */
  card: string | null;
  practice: Practice | null;

  collect: (id: string) => void;
  closeCard: () => void;
  /** Starts with a neighbour, or goes on with the next keyword. Does nothing before the first find. */
  practise: (who: string) => void;
  answer: (id: string) => void;
  stop: () => void;
};

export const useWords = create<WordsState>((set, get) => ({
  card: null,
  practice: null,

  collect: (id) => {
    if (useGame.getState().progress.keywords[id]) return;
    useGame.getState().collectKeyword(id);
    set({ card: id });
  },
  closeCard: () => {
    if (get().card) set({ card: null });
  },
  practise: (who) => {
    const { practice } = get();
    if (practice && !practice.answer) return;
    const word = pickKeyword(useGame.getState().progress, Date.now(), practice?.word ?? null);
    if (!word) return;
    const use = word.uses.find((one) => one.who === who)!;
    set({ card: null, practice: { word: word.id, who, options: optionsFor(word, use, Math.random), answer: null } });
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

/** Everything a practice shows and says. */
export function sceneOf({ word: id, who, answer }: Practice) {
  const word = findKeyword(id);
  const use = word.uses.find((one) => one.who === who)!;
  const isRight = answer === id;
  const confused: Bilingual = puzzled[id.length % puzzled.length];
  return { word, use, isRight, reply: fill(use, word), confused, reaction: isRight ? use.reaction : confused };
}
