import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { findSituation } from '../game/content';
import { matches } from '../game/judge';
import { emptyProgress, loadProgress, parseProgress, recordAnswer, recordEvent, recordFind, recordMeeting, saveProgress } from '../game/progress';
import { MAX_REPAIRS, offerRepair, slipOf } from '../game/repair';
import { bestOf, mixRooms, provesPhrase, roomsFor } from '../game/room';
import type { Bilingual, TrapKind } from '../game/schema';
import { planMeeting, scheduleReturn } from '../game/session';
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

  /** `trap` is the known mistake in a wrong answer, if it was one. */
  const answer = (round: Round, result: Omit<Feedback, 'phraseId'>, trap: TrapKind | null = null) => {
    const { situation, mode, rounds, index, moods, missed, misread, offered, repairs, progress, utterance } = get();
    const { correct } = result;
    const phrase = phraseOf(round);
    const isRoom = round.kind === 'room';
    const isSpoken = round.kind !== 'decode';
    const mood = Math.max(-2, Math.min(2, moods[round.speaker] + (correct ? 1 : -1))) as Mood;
    // In a room the English is always right, so a poor fit is no miss.
    const isMissed = !correct && !isRoom;
    if (!isRoom || provesPhrase(round, result.answer, phrase, progress)) keep(recordAnswer(progress, round.phraseId, correct, Date.now()));
    const canRepair = !correct && isSpoken && mode === 'talk' && repairs < MAX_REPAIRS;
    const repair = canRepair
      ? offerRepair(
          {
            slip: slipOf(round, result.answer, trap),
            speaker: round.speaker,
            needed: isRoom ? bestOf(round).text : phrase.text,
            before: moods[round.speaker],
            offered,
          },
          Math.random,
        )
      : null;
    set({
      feedback: { ...result, phraseId: round.phraseId },
      missed: !isMissed || missed.includes(round.phraseId) ? missed : [...missed, round.phraseId],
      misread: isRoom && !correct ? [...misread, round.phraseId] : misread,
      repair,
      offered: repair ? [...offered, repair.id] : offered,
      rounds: !isMissed ? rounds : scheduleReturn(rounds, index, situation!, Math.random),
      // In a decode round you only listen: nobody hears your answer.
      moods: isSpoken ? { ...moods, [round.speaker]: mood } : moods,
      utterance: isSpoken ? speak(isRoom ? result.answer : phrase.text, 'you') : utterance,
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
    misread: [],
    repair: null,
    offered: [],
    repairs: 0,
    ending: null,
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
      const plan = planMeeting(situation, progress, Date.now(), Math.random);
      const rounds = mode === 'talk' ? mixRooms(plan, roomsFor(situation.id), Math.random) : plan;
      set({
        screen: 'meeting',
        rounds,
        index: 0,
        moods: Object.fromEntries(situation.cast.map((c) => [c.id, 0 as Mood])),
        built: [],
        feedback: null,
        missed: [],
        misread: [],
        repair: null,
        offered: [],
        repairs: 0,
        ending: null,
        utterance: speak(rounds[0].line.en, rounds[0].speaker),
      });
    },

    choose: (optionId) => {
      const round = openRound();
      if (!round || round.kind === 'build') return;
      const option = round.options.find((o) => o.id === optionId);
      if (!option) return;
      answer(round, {
        correct: option.correct,
        answer: option.text,
        why: option.why,
        reaction: option.reaction === null ? null : { speaker: round.speaker, line: option.reaction },
      }, option.trap);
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
      }, trap?.kind);
    },

    mend: (optionId) => {
      const { screen, repair, repairs, moods } = get();
      const option = screen === 'meeting' && !repair?.chosen && repair?.options.find((o) => o.id === optionId);
      if (!repair || !option) return;
      set({
        repair: { ...repair, chosen: option },
        repairs: repairs + 1,
        moods: option.correct ? { ...moods, [option.reaction.speaker]: repair.before } : moods,
        utterance: speak(option.said.at(-1)!, 'you'),
      });
    },

    next: () => {
      const { screen, situation, rounds, index, moods, feedback, progress } = get();
      if (screen !== 'meeting' || !feedback) return;
      const round = rounds[index + 1];
      if (round) {
        set({ index: index + 1, built: [], feedback: null, repair: null, utterance: speak(round.line.en, round.speaker) });
        return;
      }
      const ending = endingFor(moods);
      keep(recordEvent(recordMeeting(progress, situation!.id, ending), situation!.id, ending, Date.now()));
      set({ screen: 'result', ending, repair: null, utterance: null });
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
