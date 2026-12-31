/** The contract between engine, interface and 3D scene. All three meet only in src/stores/game.ts. */
import type { Tone } from './roomSchema';
import type { Bilingual, Situation, TrapKind } from './schema';
import type { TuneScene } from './tuneSchema';

export type Screen = 'map' | 'briefing' | 'meeting' | 'result';

export type Option = {
  id: string;
  text: string;
  correct: boolean;
  trap: TrapKind | null;
  /** Works, but has a price: only in a story. */
  isCostly?: boolean;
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
  | (Base & { kind: 'reply'; options: Option[] })
  | RoomRound
  | AskRound
  | TuneRound;

/** All three versions of `intent` are good English; `correct` marks the one that fits this listener and this moment. */
export type RoomRound = Base & {
  kind: 'room';
  intent: Bilingual;
  options: (Option & { tone: Tone; reaction: Bilingual })[];
  /** True when something serious counts more here than how the listener usually likes it. */
  stakes: boolean;
};

/** Something about their vague line that you can ask first. */
export type AskQuestion = {
  id: string;
  /** Two are useful; `trap` is a mistake or too blunt, `idle` is polite but no help. */
  kind: 'useful' | 'trap' | 'idle';
  /** How it lands, as in an answer: only the trap annoys. */
  correct: boolean;
  /** Your words, as in a repair, but always one part. */
  said: string[];
  reaction: { speaker: string; line: Bilingual };
  /** What you know now, or why you learned nothing. */
  note: Bilingual;
  /** Why it is a good question; null if it is not. */
  why: Bilingual | null;
};
/** They want a promise and say it vaguely. Ask first, or commit at once. It teaches no phrase. */
export type AskRound = Omit<Base, 'phraseId'> & {
  kind: 'ask';
  phraseId: null;
  aim: Bilingual;
  questions: AskQuestion[];
  /** All are good English. Each wrong one `ignores` what one useful question, given by its text, would tell you. */
  commitments: { id: string; text: string; correct: boolean; ignores: string | null; why: Bilingual; reaction: Bilingual }[];
};
/** One sentence of yours, and pieces that make it softer or harder. Trying them costs nothing, and it teaches no phrase. */
export type TuneRound = Omit<Base, 'phraseId'> & {
  kind: 'tune';
  phraseId: null;
  /** Every sentence that lands well. The first is the one worth keeping. */
  lands: string[];
} & Pick<TuneScene, 'intent' | 'stakes' | 'sentence' | 'range' | 'outcomes'>;
/** Every round that practises a phrase. */
export type PhraseRound = Exclude<Round, AskRound | TuneRound>;

export type Feedback = {
  correct: boolean;
  /** What you answered. */
  answer: string;
  /** The phrase worth remembering; null where the round was not about one. */
  phraseId: string | null;
  why: Bilingual;
  reaction: { speaker: string; line: Bilingual } | null;
  /** Where there are no options to look it up in: the known mistake you made. */
  trap?: TrapKind;
  /** A right answer with something to add. */
  note?: Bilingual;
};

/** One way to save the moment after a bad answer. */
export type RepairOption = {
  id: string;
  /** Apologising too much and defending yourself do not work. */
  kind: 'good' | 'sorry' | 'defend';
  correct: boolean;
  /** Your words, in the parts they are spoken in. */
  said: string[];
  why: Bilingual;
  reaction: { speaker: string; line: Bilingual };
};
export type Repair = {
  id: string;
  options: RepairOption[];
  /** Their mood before your answer. A good repair brings it back. */
  before: Mood;
  chosen: RepairOption | null;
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

/** How a situation is played: the usual practice, one connected story, a dream where everything is upside down, a conversation nobody asks you into, or a negotiation. */
export type Mode = 'talk' | 'story' | 'dream' | 'floor' | 'trade';

/** A story as it is being told. `facts` hold what stands on the table and what people remember. */
export type Tale = {
  facts: Record<string, string>;
  /** Phrase ids said well. */
  used: string[];
  /** Id of the ending, once it is over. */
  ending: string | null;
};

/** A conversation of the others while you look for the moment to get in. */
export type Floor = {
  /** Id in floor.json. */
  scene: string;
  /** Which line has been said last. */
  line: number;
  /** You listen, choose how to begin, or have the floor and make your point. */
  step: 'listen' | 'open' | 'point';
  /** Ids of the openers or places of the points, in the order you see them. */
  options: string[];
  /** The openers you have used, and after which line. */
  tries: { line: number; opener: string }[];
  /** Place of the point you made. */
  point: string | null;
  /** Phrase ids said well. */
  used: string[];
  /** Id of the ending, once it is over. */
  ending: string | null;
};

/** A negotiation with two colleagues who have both said no. */
export type Trade = {
  /** Id in trade.json. */
  scene: string;
  /** Goes up with every turn you begin, for the picture and the panel. */
  beat: number;
  /** You hear the second no, choose what to do, look for the words of a question or an offer (first which thing), answer a demand, or close. */
  step: 'hear' | 'choose' | 'ask' | 'offer' | 'word' | 'push' | 'close';
  /** Whom you turn to: a cast id. */
  who: string | null;
  /** The thing you are about to offer. */
  item: string | null;
  /** Ids of the wordings, in the order you see them. Empty where you choose no words. */
  options: string[];
  /** The last thing one of them said. */
  heard: { speaker: string; line: Bilingual };
  /** How many times you have spoken. */
  turns: number;
  /** By cast id: how many of their reasons you have heard. */
  known: Record<string, number>;
  /** Wordings and offers that have failed and are not shown again. */
  tried: string[];
  /** Cast ids, in the order they said yes. */
  agreed: string[];
  /** Cast ids of those who have had enough. */
  left: string[];
  /** What you no longer have. `deal` is what they said yes for. */
  gone: { item: string; to: string; how: 'deal' | 'gift' }[];
  /** What your last words did, and the line that would have worked after a poor one. */
  outcome: { kind: TradeOutcome; trap: TrapKind | null; needed: string | null } | null;
  /** Phrase ids said well. */
  used: string[];
  /** Id of the ending, once it is over. */
  ending: string | null;
};
export type TradeOutcome = 'hinted' | 'opened' | 'yes' | 'early' | 'no' | 'gift' | 'refused' | 'gave-in' | 'mistake' | 'closed' | 'parted' | 'overpaid';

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
  /** In an ask round: what you have asked so far, in order. */
  asked: AskQuestion[];
  /** In a tune round: ids of the pieces that are switched on. */
  pieces: string[];
  /** Set once the round is answered. */
  feedback: Feedback | null;
  /** Phrase ids missed in this meeting. */
  missed: string[];
  /** Phrase ids of the rooms in this meeting where the tone did not fit. Their English was fine. */
  misread: string[];
  /** Offered after a spoken answer that went badly; `next` skips it. */
  repair: Repair | null;
  /** Ids of the repairs offered in this meeting. */
  offered: string[];
  /** How many of them you tried. */
  repairs: number;
  ending: Ending | null;
  /** Your level when this meeting began, to tell whether you have risen since. */
  levelBefore: number;
  /** Set while a story is played and on its result; null in every other mode. */
  tale: Tale | null;
  /** Set while you play "Take the floor" and on its result; null in every other mode. There are no rounds then. */
  floor: Floor | null;
  /** Set while you negotiate and on its result; null in every other mode. There are no rounds then either. */
  trade: Trade | null;
  utterance: Utterance | null;
  progress: Progress;

  /** Load saved progress. Call after the page mounts and when another tab saves; the store never reads storage by itself. */
  hydrate: () => void;
  openMap: () => void;
  openBriefing: (situationId: string, mode?: Mode) => void;
  start: () => void;
  /** Answer a decode, reply or room round, say an opener or a point in "Take the floor", or choose anything in a negotiation. */
  choose: (optionId: string) => void;
  /** "Take the floor": let them go on, also when you have already taken a breath. */
  keepListening: () => void;
  /** "Take the floor": see how you could begin. */
  stepIn: () => void;
  /** Put a tile at `at` (end by default). Also moves a tile that is already placed. */
  placeTile: (tileId: string, at?: number) => void;
  removeTile: (tileId: string) => void;
  /** In a tune round: switch a piece on or off. Only a try, so nobody answers. */
  toggle: (pieceId: string) => void;
  /** Answer a build round with the tiles placed so far, or a tune round with the pieces that are on. */
  say: () => void;
  /** Answer a recall round with what you typed. */
  recall: (text: string) => void;
  /** Show the next word that is missing from what you have typed. */
  hint: (draft: string) => void;
  /** "I don't remember": ends a recall round and shows the phrase. */
  giveUp: () => void;
  /** In an ask round: find out more before you commit. */
  ask: (questionId: string) => void;
  /** Answer an ask round. */
  commit: (commitmentId: string) => void;
  /** Try to save the moment. The phrase still counts as missed. */
  mend: (optionId: string) => void;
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
