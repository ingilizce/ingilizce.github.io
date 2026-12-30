import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findSituation } from '../game/content';
import { matches } from '../game/judge';
import { emptyProgress, loadProgress, parseProgress, recordAnswer, recordEvent, recordFind, recordMeeting, saveProgress } from '../game/progress';
import type { Bilingual } from '../game/schema';
import { planMeeting, scheduleReturn } from '../game/session';
import { answerStory, beginStory, endingOf, findStory } from '../game/story';
import type { Ending, Feedback, GameState, Mood, Progress, Round, Utterance } from '../game/types';

type BuildRound = Extract<Round, { kind: 'build' }>;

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

  const phraseOf = (round: Round) => get().situation!.phrases.find((p) => p.id === round.phraseId)!;

  const answer = (round: Round, result: Omit<Feedback, 'phraseId'>) => {
    const { situation, rounds, index, moods, missed, progress, utterance } = get();
    const { correct } = result;
    const isSpoken = round.kind !== 'decode';
    const mood = Math.max(-2, Math.min(2, moods[round.speaker] + (correct ? 1 : -1))) as Mood;
    keep(recordAnswer(progress, round.phraseId, correct, Date.now()));
    set({
      feedback: { ...result, phraseId: round.phraseId },
      missed: correct || missed.includes(round.phraseId) ? missed : [...missed, round.phraseId],
      rounds: correct ? rounds : scheduleReturn(rounds, index, situation!, Math.random),
      // In a decode round you only listen: nobody hears your answer.
      moods: isSpoken ? { ...moods, [round.speaker]: mood } : moods,
      utterance: isSpoken ? speak(phraseOf(round).text, 'you') : utterance,
    });
  };

  return {
    screen: 'map',
    situation: null,
    mode: 'talk',
    rounds: [],
    index: 0,
    moods: {},
    built: [],
    feedback: null,
    missed: [],
    ending: null,
    tale: null,
    utterance: null,
    progress: emptyProgress(),

    hydrate: () => {
      const progress = loadProgress();
      if (progress) set({ progress });
    },

    openMap: () => set({ screen: 'map', utterance: null }),

    openBriefing: (situationId, mode = 'talk') => {
      const situation = findSituation(situationId);
      if (!situation || get().screen === 'meeting') return;
      set({ screen: 'briefing', situation, mode, utterance: null });
    },

    start: () => {
      const { screen, situation, mode, progress } = get();
      if (!situation || (screen !== 'briefing' && screen !== 'result')) return;
      const story = mode === 'story' ? findStory(situation.id) : null;
      const { rounds, tale } = story
        ? beginStory(story, situation, Math.random)
        : { rounds: planMeeting(situation, progress, Date.now(), Math.random), tale: null };
      set({
        screen: 'meeting',
        rounds,
        index: 0,
        moods: Object.fromEntries(situation.cast.map((c) => [c.id, 0 as Mood])),
        built: [],
        feedback: null,
        missed: [],
        ending: null,
        tale,
        utterance: speak(rounds[0].line.en, rounds[0].speaker),
      });
    },

    choose: (optionId) => {
      const round = openRound();
      if (!round || round.kind === 'build') return;
      const option = round.options.find((o) => o.id === optionId);
      if (!option) return;
      if (get().tale) {
        const { progress, said, change } = answerStory(get(), optionId, Date.now(), Math.random);
        if (progress !== get().progress) keep(progress);
        set({ ...change, utterance: speak(said, 'you') });
        return;
      }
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

    next: () => {
      const { screen, situation, rounds, index, moods, feedback, progress, tale } = get();
      if (screen !== 'meeting' || !feedback) return;
      const round = rounds[index + 1];
      if (round) {
        set({ index: index + 1, built: [], feedback: null, utterance: speak(round.line.en, round.speaker) });
        return;
      }
      if (tale) {
        // It has its own place in the diary: the best ending of the situation is about practice.
        const story = findStory(situation!.id)!;
        const { id, mood } = endingOf(story, tale.facts, moods);
        get().remember(story.id, id);
        set({ screen: 'result', ending: mood, tale: { ...tale, ending: id }, utterance: null });
        return;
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
