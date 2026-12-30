/** The contract between engine, interface and 3D scene. All three meet only in src/stores/game.ts. */
import type { Bilingual, Situation, TrapKind } from './schema';

export type Screen = 'map' | 'briefing' | 'meeting' | 'result';

export type Option = {
  id: string;
  text: string;
  correct: boolean;
  trap: TrapKind | null;
  /** Why it works or fails. */
  why: Bilingual;
  /** What the other person says back; null where nobody answers. */
  reaction: Bilingual | null;
};
export type Tile = { id: string; text: string };

type Base = {
  id: string;
  phraseId: string;
  /** Cast member talking to you. */
  speaker: string;
  /** What they say. */
  line: Bilingual;
  /** True when this phrase was missed earlier and has come back. */
  isReturn: boolean;
};
export type Round =
  /** They use the phrase. What do they really mean? */
  | (Base & { kind: 'decode'; options: Option[] })
  /** You know what you want to say (`intent`). Put the pieces in order. */
  | (Base & { kind: 'build'; intent: Bilingual; tiles: Tile[]; reaction: Bilingual })
  /** You know the phrase. Type it from memory; `intent` is all you get. */
  | (Base & { kind: 'recall'; intent: Bilingual; reaction: Bilingual })
  /** Answer them. Every choice has a consequence. */
  | (Base & { kind: 'reply'; options: Option[] });

export type Feedback = {
  correct: boolean;
  /** What you answered. */
  answer: string;
  /** The phrase worth remembering. */
  phraseId: string;
  why: Bilingual;
  reaction: { speaker: string; line: Bilingual } | null;
  /** Where there are no options to look it up in: the known mistake you made. */
  trap?: TrapKind;
  /** A right answer with something to add. */
  note?: Bilingual;
};

/** -2 has had enough, 0 neutral, 2 on your side. */
export type Mood = -2 | -1 | 0 | 1 | 2;
export type Ending = 'great' | 'okay' | 'bad';

/** `voice` is a cast id, or 'you'. `id` changes even if the text repeats. */
export type Utterance = { text: string; voice: string; id: number };

export type PhraseProgress = {
  /** 0 = just missed, 5 = known well. */
  box: number;
  seen: number;
  missed: number;
  /** When its rest began, in epoch milliseconds: the last miss or climb. */
  lastSeen: number;
};
/** One thing that happened: how often, how it ended last time, and when (epoch milliseconds). */
export type Memory = { times: number; last: string; at: number };
export type Progress = {
  version: 3;
  phrases: Record<string, PhraseProgress>;
  /** Only those found so far. */
  keywords: Record<string, PhraseProgress>;
  situations: Record<string, { played: number; best: Ending }>;
  /** What happened to you, by event id: people and places in the forest can refer to it. */
  diary: Record<string, Memory>;
};

/** How a situation is played: the usual practice, one connected story, or a dream where everything is upside down. */
export type Mode = 'talk' | 'story' | 'dream';

export type GameState = {
  screen: Screen;
  situation: Situation | null;
  mode: Mode;
  rounds: Round[];
  index: number;
  /** Mood per cast id. */
  moods: Record<string, Mood>;
  /** Tile ids placed so far in a build round, in order. */
  built: string[];
  /** In a recall round: the words of the phrase shown as a hint, by their place in it. */
  revealed: number[];
  /** Set once the round is answered. */
  feedback: Feedback | null;
  /** Phrase ids missed in this meeting. */
  missed: string[];
  ending: Ending | null;
  utterance: Utterance | null;
  progress: Progress;

  /** Load saved progress. Call after the page mounts and when another tab saves; the store never reads storage by itself. */
  hydrate: () => void;
  openMap: () => void;
  openBriefing: (situationId: string, mode?: Mode) => void;
  start: () => void;
  /** Answer a decode or reply round. */
  choose: (optionId: string) => void;
  /** Put a tile at `at` (end by default). Also moves a tile that is already placed. */
  placeTile: (tileId: string, at?: number) => void;
  removeTile: (tileId: string) => void;
  /** Answer a build round with the tiles placed so far. */
  say: () => void;
  /** Answer a recall round with what you typed. */
  recall: (text: string) => void;
  /** Show the next word that is missing from what you have typed. */
  hint: (draft: string) => void;
  /** "I don't remember": ends a recall round and shows the phrase. */
  giveUp: () => void;
  next: () => void;
  /** Speak the latest line again. */
  repeat: () => void;
  /** Keep a keyword found in the forest. */
  collectKeyword: (id: string) => void;
  answerKeyword: (id: string, correct: boolean) => void;
  /** Answer with a phrase outside a meeting. */
  answerPhrase: (id: string, correct: boolean) => void;
  /** Writes an event into the diary; `how` says how it ended. Both have the form of a content id. */
  remember: (event: string, how: string) => void;
  exportProgress: () => string;
  /** False if the text is not valid progress; the saved progress is then untouched. */
  importProgress: (text: string) => boolean;
  resetProgress: () => void;
};
