/** The tin-can telephone: a fast line without its words, one question, and then every word. Which call is next is in game/calls.ts. */
import { create } from 'zustand';
import { PHONE, RIGHT, callKey, findCall, pickCall, wordsOf } from '../game/calls';
import type { Call } from '../game/callsSchema';
import { shuffle } from '../game/session';
import { useGame } from './game';
import { useMenu } from './menu';
import { useSpoken, type Part } from './spoken';

export type Calling = {
  call: string;
  /** You stand at the telephone. False when you listen from the menu. */
  isThere: boolean;
  step: 'listen' | 'ask' | 'end';
  /** Which version was asked for, until it is over: as it was said, or word for word. */
  playing: 'fast' | 'careful' | null;
  /** That voice has begun. */
  isHeard: boolean;
  /** Nobody can be heard, so the line is read as it sounds, and the blanks hide what its short words stand for. */
  isSilent: boolean;
  /** You know the line well enough for the question: heard to its end, or read. */
  isKnown: boolean;
  /** Places of the words you have uncovered, in that order. */
  shown: number[];
  /** Places of the answers in the content, in the order you see them. */
  options: number[];
  answer: number | null;
};

type CallsState = {
  now: Calling | null;
  /** Picks up the telephone, there or from the menu. */
  pickUp: (isThere?: boolean) => void;
  /** To the question, through it, and off the line. */
  goOn: () => void;
  /** Hear the line again, also from the open question, which waits. Without sound it goes back to the words. */
  again: () => void;
  /** At the end: hear it word for word. */
  slowly: () => void;
  /** Uncovers one word. It has no price. */
  show: (place: number) => void;
  /** `index` as in the content. */
  answer: (index: number) => void;
  leave: () => void;
};

const fast = ({ who, say }: Call): Part => ({ voice: who, text: say.en, isFast: true });
const careful = ({ who, careful }: Call): Part => ({ voice: who, text: careful.say });
/** Seconds until the first word, as in overhear.ts: some browsers promise a voice and never speak. */
const PATIENCE = 9;

export const useCalls = create<CallsState>((set, get) => {
  /** What we asked for, to know our own line from others. */
  let told: Part[] = [];
  const change = (part: Partial<Calling>) => {
    const { now } = get();
    if (now) set({ now: { ...now, ...part } });
  };
  /** The voice is gone. While you listen, you go on by reading; later the words are on the screen anyway. */
  const cut = ({ step }: Calling) => change(step === 'listen' ? { playing: null, isSilent: true, isKnown: true } : { playing: null });

  const play = (version: 'fast' | 'careful') => {
    const { call: id } = get().now!;
    const { canSpeak, tell } = useSpoken.getState();
    if (!canSpeak) return cut(get().now!);
    const call = findCall(id);
    // Before the voice, which may give up at once.
    change({ playing: version, isHeard: false, isSilent: false });
    const mine = (told = [version === 'fast' ? fast(call) : careful(call)]);
    tell(mine, version === 'fast' ? [careful(call)] : []);
    setTimeout(() => {
      const { now } = get();
      if (told !== mine || !now?.playing || now.isHeard) return;
      cut(now);
      useSpoken.getState().quiet();
    }, PATIENCE * 1000);
  };

  useSpoken.subscribe(({ parts, at, isOver, canSpeak }) => {
    const { now } = get();
    if (!now) return;
    // Switched off, also between two hearings.
    if (!canSpeak) return now.playing || (now.step === 'listen' && !now.isSilent) ? cut(now) : undefined;
    if (!now.playing) return;
    if (parts !== told) return cut(now);
    if (isOver) return now.isHeard ? change({ playing: null, isKnown: true }) : cut(now);
    if (at !== null && !now.isHeard) change({ isHeard: true });
  });
  // Opening or closing the menu, turning its page and starting a meeting all end it.
  useMenu.subscribe(({ page }, before) => {
    if (page !== before.page) get().leave();
  });
  useGame.subscribe(({ screen }) => {
    if (screen !== 'map') get().leave();
  });

  return {
    now: null,

    pickUp: (isThere = false) => {
      if (get().now) return;
      set({
        now: {
          call: pickCall(useGame.getState().progress).id, isThere, step: 'listen', playing: null, isHeard: false, isSilent: false,
          isKnown: false, shown: [], options: shuffle([0, 1, 2], Math.random), answer: null,
        },
      });
      play('fast');
    },
    goOn: () => {
      const { now, leave } = get();
      if (!now) return;
      if (now.step === 'end') return leave();
      if (now.step === 'listen' ? !now.isKnown : now.answer === null) return;
      change({ step: now.step === 'listen' ? 'ask' : 'end', playing: null });
      useSpoken.getState().quiet();
    },
    again: () => {
      const { now } = get();
      if (!now || (now.step === 'ask' && now.answer !== null)) return;
      if (now.step === 'ask') change({ step: 'listen' });
      play('fast');
    },
    slowly: () => {
      if (get().now?.step === 'end') play('careful');
    },
    show: (place) => {
      const { now } = get();
      if (now?.step !== 'listen' || now.shown.includes(place) || !wordsOf(findCall(now.call))[place]) return;
      change({ shown: [...now.shown, place] });
    },
    answer: (index) => {
      const { now } = get();
      if (now?.step !== 'ask' || now.answer !== null || !now.options.includes(index)) return;
      change({ answer: index });
      useGame.getState().remember(callKey(findCall(now.call)), index === RIGHT ? 'understood' : 'missed');
    },
    leave: () => {
      if (!get().now) return;
      set({ now: null });
      useSpoken.getState().quiet();
    },
  };
});

/** What would be said if you picked up the telephone now, so it can be made while you walk up. */
export const ringing = (near: string | null): Part[] => (near === PHONE ? [fast(pickCall(useGame.getState().progress))] : []);
