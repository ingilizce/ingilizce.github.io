/** You hide in a bush while two colleagues talk: first by ear, then two questions, then the words. Which scene is next is in game/overhear.ts. */
import { create } from 'zustand';
import { RIGHT, diaryKey, findScene, findSpot, gazeOf, overheard, pickScene } from '../game/overhear';
import type { OverheardLine } from '../game/overhearSchema';
import { shuffle } from '../game/session';
import { useGame } from './game';
import { useMenu } from './menu';
import { useSpoken, type Part } from './spoken';

export type Listening = {
  scene: string;
  /** The hiding place, or null when you listen from the menu. */
  spot: string | null;
  step: 'listen' | 'ask' | 'end';
  /** The line being said, or the last one read; -1 before the first. */
  line: number;
  /** The voices are at it. */
  isPlaying: boolean;
  /** Nobody can be heard, so the words come line by line. */
  isSilent: boolean;
  /** You asked for the words. */
  isRead: boolean;
  /** You know the whole conversation, by ear or line by line. */
  isKnown: boolean;
  question: 0 | 1;
  /** Places of the answers in answersTo(), in the order you see them. */
  options: number[];
  answer: number | null;
  missed: number;
};

type OverhearState = {
  now: Listening | null;
  /** Hides near a place, in a bush or from the menu, and listens to the next scene there. */
  hide: (place: string, spot?: string | null) => void;
  /** To the next line, to the questions, through them, and out of the bush. */
  goOn: () => void;
  /** Hear it again, or read it again without sound. Not between an answer and what follows. */
  again: () => void;
  showWords: (isRead: boolean) => void;
  /** `index` as in answersTo(). */
  answer: (index: number) => void;
  leave: () => void;
};

const partsOf = (lines: OverheardLine[]): Part[] => lines.map(({ who, say }) => ({ voice: who, text: say.en }));
/** Seconds until the first word. Some browsers promise a voice and never speak, and never say so. */
const PATIENCE = 9;
const newOptions = () => shuffle([0, 1, 2], Math.random);

export const useOverhear = create<OverhearState>((set, get) => {
  /** The conversation as we asked for it, to know our own lines from others. */
  let told: Part[] = [];
  const change = (part: Partial<Listening>) => {
    const { now } = get();
    if (now) set({ now: { ...now, ...part } });
  };
  const lastOf = ({ scene }: Listening) => findScene(scene).lines.length - 1;

  const play = () => {
    const now = get().now!;
    const { lines, caught } = findScene(now.scene);
    const { canSpeak, tell } = useSpoken.getState();
    if (!canSpeak) return change({ isPlaying: false, isSilent: true, line: now.isKnown ? lastOf(now) : 0 });
    // Before the voices, which may give up at once.
    change({ isPlaying: true, isSilent: false, line: -1 });
    told = partsOf(lines);
    tell(told, partsOf(caught));
    const mine = told;
    setTimeout(() => {
      const { now } = get();
      if (told !== mine || !now?.isPlaying || now.line >= 0) return;
      cut(now);
      useSpoken.getState().quiet();
    }, PATIENCE * 1000);
  };
  /** The voices stopped before the end: go on by reading, from the line they were at. */
  const cut = (now: Listening) => {
    const line = Math.max(0, now.line);
    change({ isPlaying: false, isSilent: true, line, isKnown: now.isKnown || line === lastOf(now) });
  };

  useSpoken.subscribe(({ parts, at, isOver, canSpeak }) => {
    const { now } = get();
    if (!now?.isPlaying) return;
    if (!canSpeak || parts !== told) return cut(now);
    if (isOver) return now.line === lastOf(now) ? change({ isPlaying: false, isKnown: true }) : cut(now);
    if (at !== null && at !== now.line) change({ line: at });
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

    hide: (place, spot = null) => {
      if (get().now) return;
      const scene = pickScene(place, useGame.getState().progress).id;
      set({
        now: {
          scene, spot, step: 'listen', line: -1, isPlaying: false, isSilent: false, isRead: false, isKnown: false,
          question: 0, options: newOptions(), answer: null, missed: 0,
        },
      });
      play();
    },
    goOn: () => {
      const { now, leave } = get();
      if (!now) return;
      const { quiet } = useSpoken.getState();
      if (now.step === 'end') return leave();
      if (now.step === 'listen') {
        if (now.isKnown || now.isRead) {
          change({ step: 'ask', isPlaying: false, isKnown: true });
          return quiet();
        }
        if (now.isPlaying) return;
        const line = now.line + 1;
        return change({ line, isKnown: line === lastOf(now) });
      }
      if (now.answer === null) return;
      if (now.question === 0) change({ question: 1, options: newOptions(), answer: null });
      else change({ step: 'end', line: -1 });
      quiet();
    },
    again: () => {
      const { now } = get();
      if (!now || (now.step === 'ask' && now.answer !== null)) return;
      if (now.step === 'ask') change({ step: 'listen' });
      // Without sound, the words of the other steps are on the screen already.
      else if (!useSpoken.getState().canSpeak) return;
      play();
    },
    showWords: (isRead) => change({ isRead }),
    answer: (index) => {
      const { now } = get();
      if (now?.step !== 'ask' || now.answer !== null || !now.options.includes(index)) return;
      const missed = now.missed + (index === RIGHT ? 0 : 1);
      const scene = findScene(now.scene);
      change({ answer: index, missed });
      if (index !== RIGHT) useSpoken.getState().tell(partsOf([scene.caught[now.question]]));
      if (now.question === 1) useGame.getState().remember(diaryKey(scene), missed ? 'missed' : 'understood');
    },
    leave: () => {
      if (!get().now) return;
      set({ now: null });
      useSpoken.getState().quiet();
    },
  };
});

/** They have noticed the bush. */
export const isCaught = (now: Listening | null) => now?.step === 'ask' && now.answer !== null && now.answer !== RIGHT;

/** The line that is being said, with or without a sound. */
export function saidNow(now: Listening | null): OverheardLine | null {
  if (!now) return null;
  const scene = findScene(now.scene);
  if (isCaught(now)) return scene.caught[now.question];
  return now.isPlaying || (now.isSilent && now.step === 'listen') ? (scene.lines[now.line] ?? null) : null;
}

/** Whom this one looks at in the scene you listen to: somebody's id, or 'you' when you are caught. Null for those who are elsewhere. */
export function gazeNow(now: Listening | null, id: string): string | null {
  if (!now) return null;
  const scene = findScene(now.scene);
  if (!overheard.places.find((place) => place.id === scene.place)!.people.includes(id)) return null;
  return isCaught(now) ? 'you' : gazeOf(scene, now.line, id);
}

/** What would be said if you hid at this place now, so it can be made while you walk up. */
export function awaiting(spot: string | null): Part[] {
  const place = findSpot(spot)?.place;
  return place ? partsOf(pickScene(place, useGame.getState().progress).lines) : [];
}
