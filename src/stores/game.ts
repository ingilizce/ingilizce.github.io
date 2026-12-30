import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findSituation } from '../game/content';
import { canNap, DREAM, isPleased, planDream, turnOver } from '../game/dream';
import { matches } from '../game/judge';
import { emptyProgress, loadProgress, parseProgress, recordAnswer, recordEvent, recordFind, recordMeeting, saveProgress } from '../game/progress';
import { isRemembered, judgeRecall, nextHint, NOTHING, silence } from '../game/recall';
import type { Bilingual } from '../game/schema';
import { planMeeting, scheduleReturn } from '../game/session';
import type { Ending, Feedback, GameState, Mood, Progress, Round, Utterance } from '../game/types';

type BuildRound = Extract<Round, { kind: 'build' }>;
type RecallRound = Extract<Round, { kind: 'recall' }>;

let lastUtterance = 0;
const speak = (text: string, voice: string): Utterance => ({ text, voice, id: ++lastUtterance });

/** What people say when your sentence makes no sense to them. */
const PUZZLED: Bilingual[] = puzzled;

function endingFor(moods: Record<string, Mood>): Ending {
  const all = Object.values(moods);
  const sum = all.reduce((total: number, mood) => total + mood, 0);
  if (sum >= 4 && all.every((mood) => mood >= 0)) return 'great';
  return sum < 0 ? 'bad' : 'okay';
}

const HELPED: Bilingual = {
  en: 'You looked at half of the words or more, so this phrase will come back soon.',
  tr: 'Kelimelerin en az yarısına baktın, bu yüzden bu kalıp yakında yine karşına çıkacak.',
};

/** The first thing that went wrong with a sentence built from pieces. */
function explainBuild(answer: string[], chunks: string[]): Bilingual {
  const extra = answer.find((text) => !chunks.includes(text));
  if (extra) return { en: `“${extra}” does not belong in this sentence.`, tr: `“${extra}” bu cümleye uymuyor.` };
  if (answer.length < chunks.length) return { en: 'Something is missing from this sentence.', tr: 'Bu cümlede eksik var.' };
  return { en: 'The pieces are right, but the order is not.', tr: 'Parçalar doğru ama sıraları yanlış.' };
}

export const useGame = create<GameState>((set, get) => {
  const keep = (progress: Progress) => {
    saveProgress(progress);
    set({ progress });
  };

  /** The round waiting for an answer, if there is one. */
  const openRound = (): Round | null => {
    const { screen, rounds, index, feedback } = get();
    return screen === 'meeting' && !feedback ? rounds[index] : null;
  };
  const openBuild = (): BuildRound | null => {
    const round = openRound();
    return round?.kind === 'build' ? round : null;
  };
  const openRecall = (): RecallRound | null => {
    const round = openRound();
    return round?.kind === 'recall' ? round : null;
  };

  const phraseOf = (round: Round) => get().situation!.phrases.find((p) => p.id === round.phraseId)!;

  /** The line you needed, in your voice. */
  const neededIn = (round: Round) => (round.kind === 'reply' && round.options.find((o) => o.correct)?.text) || phraseOf(round).text;

  /** `isKnown` is false for a right answer that did not come from you: they are pleased, but the phrase has to come back. */
  const answer = (round: Round, result: Omit<Feedback, 'phraseId'>, isKnown = result.correct) => {
    const { situation, mode, rounds, index, moods, missed, progress, utterance } = get();
    const { correct } = result;
    const isDream = mode === 'dream';
    const isSpoken = round.kind !== 'decode';
    const mood = Math.max(-2, Math.min(2, moods[round.speaker] + (isPleased(mode, correct) ? 1 : -1))) as Mood;
    // Nothing you do in a dream counts.
    if (!isDream) keep(recordAnswer(progress, round.phraseId, isKnown, Date.now()));
    set({
      feedback: { ...result, phraseId: round.phraseId },
      missed: isKnown || missed.includes(round.phraseId) ? missed : [...missed, round.phraseId],
      rounds: isKnown || isDream ? rounds : scheduleReturn(rounds, index, situation!, Math.random),
      // In a decode round you only listen: nobody hears your answer.
      moods: isSpoken ? { ...moods, [round.speaker]: mood } : moods,
      utterance: isSpoken ? speak(neededIn(round), 'you') : utterance,
    });
  };

  /** What ends with a dream. */
  const awake = (): Partial<GameState> => (get().mode === 'dream' ? { mode: 'talk', ending: null } : {});

  return {
    screen: 'map',
    situation: null,
    mode: 'talk',
    rounds: [],
    index: 0,
    moods: {},
    built: [],
    revealed: [],
    feedback: null,
    missed: [],
    ending: null,
    utterance: null,
    progress: emptyProgress(),

    hydrate: () => {
      const progress = loadProgress();
      if (progress) set({ progress });
    },

    // Leaving a dream wakes you up, and the forest knows nothing of it.
    openMap: () => set({ screen: 'map', utterance: null, ...awake() }),

    openBriefing: (situationId, mode = 'talk') => {
      const situation = findSituation(situationId);
      if (!situation || get().screen === 'meeting') return;
      if (mode === 'dream' && !canNap(situation, get().progress)) return;
      set({ ...awake(), screen: 'briefing', situation, mode, utterance: null });
    },

    start: () => {
      const { screen, situation, mode, progress } = get();
      if (!situation || (screen !== 'briefing' && screen !== 'result')) return;
      const rounds = mode === 'dream' ? planDream(situation, progress, Math.random) : planMeeting(situation, progress, Date.now(), Math.random);
      set({
        screen: 'meeting',
        rounds,
        index: 0,
        moods: Object.fromEntries(situation.cast.map((c) => [c.id, 0 as Mood])),
        built: [],
        revealed: [],
        feedback: null,
        missed: [],
        ending: null,
        utterance: speak(rounds[0].line.en, rounds[0].speaker),
      });
    },

    choose: (optionId) => {
      const round = openRound();
      if (!round || !('options' in round)) return;
      const option = round.options.find((o) => o.id === optionId);
      if (!option) return;
      answer(round, {
        correct: option.correct,
        answer: option.text,
        why: option.why,
        reaction: option.reaction === null ? null : { speaker: round.speaker, line: option.reaction },
      });
    },

    placeTile: (tileId, at) => {
      if (!openBuild()?.tiles.some((t) => t.id === tileId)) return;
      const others = get().built.filter((id) => id !== tileId);
      set({ built: others.toSpliced(at ?? others.length, 0, tileId) });
    },

    removeTile: (tileId) => {
      if (openBuild()) set({ built: get().built.filter((id) => id !== tileId) });
    },

    say: () => {
      const round = openBuild();
      const { built, index } = get();
      if (!round || built.length === 0) return;
      const phrase = phraseOf(round);
      const pieces = built.map((id) => round.tiles.find((t) => t.id === id)!.text);
      const text = pieces.join(' ');
      const correct = matches(text, phrase.text);
      const trap = phrase.traps.find((t) => matches(text, t.text));
      answer(round, {
        correct,
        answer: text,
        why: correct ? phrase.use : (trap?.why ?? explainBuild(pieces, phrase.chunks)),
        reaction: {
          speaker: round.speaker,
          line: correct ? round.reaction : (trap?.reaction ?? PUZZLED[index % PUZZLED.length]),
        },
      });
    },

    recall: (text) => {
      const round = openRecall();
      const { index, revealed } = get();
      if (!round || !text.trim()) return;
      const phrase = phraseOf(round);
      const { correct, why, trap, note } = judgeRecall(text, phrase);
      const isKnown = correct && isRemembered(phrase.text, revealed);
      answer(
        round,
        {
          correct,
          answer: text.trim(),
          why,
          reaction: {
            speaker: round.speaker,
            line: correct ? round.reaction : (trap?.reaction ?? PUZZLED[index % PUZZLED.length]),
          },
          trap: trap?.kind,
          note: correct && !isKnown ? HELPED : note,
        },
        isKnown,
      );
    },

    hint: (draft) => {
      const round = openRecall();
      if (!round) return;
      const { revealed } = get();
      const word = nextHint(draft, phraseOf(round).text, revealed);
      if (word !== null) set({ revealed: [...revealed, word] });
    },

    giveUp: () => {
      const round = openRecall();
      if (!round) return;
      const { say } = silence[get().index % silence.length];
      answer(round, { correct: false, answer: NOTHING, why: phraseOf(round).use, reaction: { speaker: round.speaker, line: say } });
    },

    next: () => {
      const { screen, situation, mode, rounds, index, moods, feedback, progress } = get();
      if (screen !== 'meeting' || !feedback) return;
      const round = rounds[index + 1];
      if (round) {
        set({ index: index + 1, built: [], revealed: [], feedback: null, utterance: speak(round.line.en, round.speaker) });
        return;
      }
      if (mode === 'dream') {
        const ending = endingFor(turnOver(moods));
        keep(recordEvent(progress, DREAM, ending, Date.now()));
        return set({ screen: 'result', ending, utterance: null });
      }
      const ending = endingFor(moods);
      keep(recordEvent(recordMeeting(progress, situation!.id, ending), situation!.id, ending, Date.now()));
      set({ screen: 'result', ending, utterance: null });
    },

    repeat: () => {
      const { utterance } = get();
      if (utterance) set({ utterance: speak(utterance.text, utterance.voice) });
    },

    collectKeyword: (id) => {
      const { progress } = get();
      if (!progress.keywords[id]) keep(recordFind(progress, id, Date.now()));
    },

    answerKeyword: (id, correct) => keep(recordAnswer(get().progress, id, correct, Date.now(), 'keywords')),

    answerPhrase: (id, correct) => keep(recordAnswer(get().progress, id, correct, Date.now())),

    remember: (event, how) => keep(recordEvent(get().progress, event, how, Date.now())),

    exportProgress: () => JSON.stringify(get().progress),

    importProgress: (text) => {
      const progress = parseProgress(text);
      if (progress) keep(progress);
      return progress !== null;
    },

    resetProgress: () => keep(emptyProgress()),
  };
});
