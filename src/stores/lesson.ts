import { create } from 'zustand';
import {
  LISTEN_TASKS,
  NOUNS,
  PREPS,
  SAY_TASKS,
  command,
  describe,
  isSpot,
  sameSpot,
  type Command,
  type Movable,
  type Noun,
  type Prep,
  type Spot,
} from '../lesson/words';

export const PHASES = ['meet', 'move', 'listen', 'say', 'free'] as const;
export type Phase = (typeof PHASES)[number];
export type Places = Record<Movable, Spot | null>;
export type Feedback = { kind: 'correct' | 'wrong' | 'impossible'; said: Command } | null;

const HOME: Places = { cat: null, ball: null, cup: null };

export type LessonState = {
  phase: Phase;
  places: Places;
  /** Object being dragged or picked by tap/keyboard. */
  held: Movable | null;
  /** Spot under the held object, for the live sentence. */
  hover: Spot | null;
  /** Last noun tapped: shows its label. */
  focused: Noun | null;
  met: Noun[];
  foundPreps: Prep[];
  taskIndex: number;
  feedback: Feedback;
  /** Last completed placement, described in the sentence bar. */
  last: Command | null;
  /** English to speak aloud; `id` changes even if the text repeats. */
  utterance: { text: string; id: number } | null;

  tap: (noun: Noun) => void;
  pick: (movable: Movable) => void;
  setHover: (spot: Spot | null) => void;
  /** Release the held object. null returns it to where it was. */
  drop: (spot: Spot | null) => void;
  /** Carry out a sentence built from word tiles. */
  say: (sentence: Command) => void;
  repeat: () => void;
  nextTask: () => void;
  goTo: (phase: Phase) => void;
};

export const tasksOf = (phase: Phase): readonly Command[] =>
  phase === 'listen' ? LISTEN_TASKS : phase === 'say' ? SAY_TASKS : [];
export const currentTask = (s: LessonState): Command | null => tasksOf(s.phase)[s.taskIndex] ?? null;
export const isTaskDone = (s: LessonState) => s.feedback?.kind === 'correct';
export const isPhaseDone = (s: LessonState): boolean => {
  if (s.phase === 'meet') return s.met.length === NOUNS.length;
  if (s.phase === 'move') return s.foundPreps.length === PREPS.length;
  if (s.phase === 'free') return false;
  return s.taskIndex === tasksOf(s.phase).length - 1 && isTaskDone(s);
};

const add = <T>(list: T[], item: T) => (list.includes(item) ? list : [...list, item]);
let utteranceId = 0;
const speak = (text: string) => ({ utterance: { text, id: ++utteranceId } });

/** A task must need doing: if its object is already there, send it home. */
const prepare = (places: Places, task: Command | undefined): Places =>
  task && sameSpot(places[task.movable], task) ? { ...places, [task.movable]: null } : places;

export const useLesson = create<LessonState>()((set, get) => {
  /** Moves the object, then judges it against the current task. */
  const place = (said: Command) => {
    const s = get();
    const task = currentTask(s);
    const spot: Spot = { prep: said.prep, anchor: said.anchor };
    const correct = !!task && task.movable === said.movable && sameSpot(task, spot);
    set({
      places: { ...s.places, [said.movable]: spot },
      held: null,
      hover: null,
      focused: null,
      last: said,
      foundPreps: s.phase === 'move' ? add(s.foundPreps, said.prep) : s.foundPreps,
      feedback: task ? { kind: correct ? 'correct' : 'wrong', said } : null,
      ...speak(describe(said)),
    });
  };

  return {
    phase: 'meet',
    places: HOME,
    held: null,
    hover: null,
    focused: null,
    met: [],
    foundPreps: [],
    taskIndex: 0,
    feedback: null,
    last: null,
    utterance: null,

    tap: (noun) =>
      set((s) => ({
        focused: noun,
        met: s.phase === 'meet' ? add(s.met, noun) : s.met,
        ...speak(noun),
      })),

    pick: (movable) => {
      const s = get();
      if (s.phase === 'meet' || s.phase === 'say' || isTaskDone(s)) return;
      set({ held: movable, hover: null, focused: null, feedback: null });
    },
    setHover: (spot) => {
      const s = get();
      if (s.held && !sameSpot(s.hover, spot)) set({ hover: spot });
    },
    drop: (spot) => {
      const { held } = get();
      if (!held) return;
      if (spot && isSpot(spot)) place({ movable: held, prep: spot.prep, anchor: spot.anchor });
      else set({ held: null, hover: null });
    },

    say: (said) => {
      const s = get();
      if ((s.phase !== 'say' && s.phase !== 'free') || isTaskDone(s)) return;
      if (isSpot(said)) place(said);
      else set({ feedback: { kind: 'impossible', said }, last: null, ...speak(command(said)) });
    },

    repeat: () => {
      const s = get();
      const task = s.phase === 'listen' ? currentTask(s) : null;
      const text = task && !isTaskDone(s) ? command(task) : s.last ? describe(s.last) : s.focused;
      if (text) set(speak(text));
    },

    nextTask: () => {
      const s = get();
      const task = tasksOf(s.phase)[s.taskIndex + 1];
      if (!isTaskDone(s) || !task) return;
      set({
        taskIndex: s.taskIndex + 1,
        places: prepare(s.places, task),
        feedback: null,
        last: null,
        ...(s.phase === 'listen' ? speak(command(task)) : {}),
      });
    },

    goTo: (phase) => {
      const first = tasksOf(phase)[0];
      set({
        phase,
        places: phase === 'free' ? get().places : HOME,
        held: null,
        hover: null,
        focused: null,
        taskIndex: 0,
        feedback: null,
        last: null,
        met: phase === 'meet' ? [] : get().met,
        foundPreps: phase === 'move' ? [] : get().foundPreps,
        ...(phase === 'listen' && first ? speak(command(first)) : {}),
      });
    },
  };
});
