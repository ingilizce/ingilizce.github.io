import { create } from 'zustand';
import puzzled from '../content/puzzled.json';
import { howItWent, MAX_QUESTIONS } from '../game/ask';
import { findSituation } from '../game/content';
import { canNap, DREAM, isPleased, planDream, turnOver } from '../game/dream';
import { addExtra, planExtra } from '../game/extra';
import { beginFloor, findFloor, floorEvent, goOn, heardIn, listenOn, makePoint, MOOD_OF, stepIn, tryOpener } from '../game/floor';
import type { FloorEnding } from '../game/floorSchema';
import { matches } from '../game/judge';
import { levelOf } from '../game/level';
import { emptyProgress, loadProgress, parseProgress, recordAnswer, recordEvent, recordFind, recordMeeting, saveProgress } from '../game/progress';
import { isRemembered, judgeRecall, nextHint, NOTHING, silence } from '../game/recall';
import { MAX_REPAIRS, offerRepair, slipOf } from '../game/repair';
import { bestOf, mixRooms, provesPhrase, roomsFor } from '../game/room';
import type { Bilingual, TrapKind } from '../game/schema';
import { planMeeting, scheduleReturn } from '../game/session';
import { answerStory, beginStory, endingOf, findStory } from '../game/story';
import { beginTrade, findTrade, goOnTrade, sayTrade, TRADE_MOOD, tradeEvent, tradeOptions, turnTrade } from '../game/trade';
import type { TradeEnding } from '../game/tradeSchema';
import { landingOf, piecesOf, sentenceOf } from '../game/tune';
import type { Ending, Feedback, Floor, GameState, Mood, PhraseRound, Progress, Round, Trade, Utterance } from '../game/types';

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

  const openAsk = () => {
    const round = openRound();
    return round?.kind === 'ask' ? round : null;
  };
  const openTune = () => {
    const round = openRound();
    return round?.kind === 'tune' ? round : null;
  };
  /** Everybody's mood after one of them has warmed or cooled by a step. */
  const moodsAfter = (who: string, step: 1 | -1) => {
    const { moods } = get();
    return { ...moods, [who]: Math.max(-2, Math.min(2, moods[who] + step)) as Mood };
  };

  const phraseOf = (round: PhraseRound) => get().situation!.phrases.find((p) => p.id === round.phraseId)!;

  /** The line you needed, in your voice. */
  const neededIn = (round: PhraseRound) => (round.kind === 'reply' && round.options.find((o) => o.correct)?.text) || phraseOf(round).text;

  type Extra = {
    /** The known mistake in a wrong answer, if it was one. */
    trap?: TrapKind | null;
    /** False for a right answer that did not come from you: they are pleased, but the phrase has to come back. */
    isKnown?: boolean;
  };
  const answer = (round: PhraseRound, result: Omit<Feedback, 'phraseId'>, { trap = null, isKnown = result.correct }: Extra = {}) => {
    const { situation, mode, rounds, index, moods, missed, misread, offered, repairs, progress, utterance } = get();
    const { correct } = result;
    const phrase = phraseOf(round);
    const isRoom = round.kind === 'room';
    const isDream = mode === 'dream';
    const isSpoken = round.kind !== 'decode';
    const mood = Math.max(-2, Math.min(2, moods[round.speaker] + (isPleased(mode, correct) ? 1 : -1))) as Mood;
    // In a room the English is always right, so a poor fit is no miss.
    const isMissed = !isKnown && !isRoom;
    // Nothing you do in a dream counts.
    if (!isDream && (!isRoom || provesPhrase(round, result.answer, phrase, progress))) keep(recordAnswer(progress, round.phraseId, isKnown, Date.now()));
    // Silence cannot be taken back.
    const canRepair = !correct && isSpoken && mode === 'talk' && repairs < MAX_REPAIRS && result.answer !== NOTHING;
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
      rounds: !isMissed || isDream ? rounds : scheduleReturn(rounds, index, situation!, Math.random),
      // In a decode round you only listen: nobody hears your answer.
      moods: isSpoken ? { ...moods, [round.speaker]: mood } : moods,
      utterance: isSpoken ? speak(isRoom ? result.answer : neededIn(round), 'you') : utterance,
    });
  };

  /** Shows the next line, or the choice you have now. Only new lines are said. */
  const showFloor = (floor: Floor) => {
    const { situation, floor: before, utterance } = get();
    if (floor.ending) {
      get().remember(floorEvent(findFloor(situation!.id)!), floor.ending);
      return set({ screen: 'result', ending: MOOD_OF[floor.ending as FloorEnding], floor, feedback: null, utterance: null });
    }
    const { speaker, line } = heardIn(floor);
    set({ floor, feedback: null, utterance: floor.line === before?.line ? utterance : speak(line.en, speaker) });
  };
  /** The floor while you may still choose something. */
  const openFloor = () => {
    const { screen, floor, feedback } = get();
    return screen === 'meeting' && !feedback ? floor : null;
  };

  /** The next turn of a negotiation, or its end. Only new lines are said. */
  const showTrade = (trade: Trade) => {
    const { situation, trade: before, utterance } = get();
    if (trade.ending) {
      get().remember(tradeEvent(findTrade(situation!.id)!), trade.ending);
      return set({ screen: 'result', ending: TRADE_MOOD[trade.ending as TradeEnding], trade, feedback: null, utterance: null });
    }
    const { speaker, line } = trade.heard;
    set({ trade, feedback: null, utterance: trade.heard === before?.heard ? utterance : speak(line.en, speaker) });
  };
  /** The negotiation while you may still choose something. */
  const openTrade = () => {
    const { screen, trade, feedback } = get();
    return screen === 'meeting' && !feedback ? trade : null;
  };
  const chooseInTrade = (now: Trade, id: string) => {
    if (!tradeOptions(now).some((option) => option.id === id)) return;
    const turned = turnTrade(now, id, Math.random);
    if (turned) return showTrade(turned);
    const { moods, missed, progress } = get();
    const { said, proof, ...change } = sayTrade(now, moods, id);
    if (proof) keep(recordAnswer(progress, proof.phrase, proof.isKnown, Date.now()));
    const { speaker, line } = change.feedback.reaction!;
    set({
      ...change,
      missed: !proof || proof.isKnown || missed.includes(proof.phrase) ? missed : [...missed, proof.phrase],
      utterance: said === null ? speak(line.en, speaker) : speak(said, 'you'),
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
    asked: [],
    pieces: [],
    feedback: null,
    missed: [],
    misread: [],
    repair: null,
    offered: [],
    repairs: 0,
    ending: null,
    levelBefore: 1,
    tale: null,
    floor: null,
    trade: null,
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
      const story = mode === 'story' ? findStory(situation.id) : null;
      const plan = () => {
        if (mode === 'dream') return planDream(situation, progress, Math.random);
        const usual = planMeeting(situation, progress, Date.now(), Math.random);
        if (mode !== 'talk') return usual;
        return addExtra(mixRooms(usual, roomsFor(situation.id), Math.random), planExtra(situation.id, progress, Math.random), Math.random);
      };
      const scene = mode === 'floor' ? findFloor(situation.id) : null;
      const floor = scene && beginFloor(scene);
      const deal = mode === 'trade' ? findTrade(situation.id) : null;
      const trade = deal && beginTrade(deal);
      const { rounds, tale } = story ? beginStory(story, situation, Math.random) : { rounds: floor || trade ? [] : plan(), tale: null };
      const { speaker, line } = trade ? trade.heard : floor ? heardIn(floor) : rounds[0];
      set({
        screen: 'meeting',
        rounds,
        index: 0,
        moods: Object.fromEntries(situation.cast.map((c) => [c.id, 0 as Mood])),
        built: [],
        revealed: [],
        asked: [],
        pieces: [],
        feedback: null,
        missed: [],
        misread: [],
        repair: null,
        offered: [],
        repairs: 0,
        ending: null,
        levelBefore: levelOf(progress),
        tale,
        floor,
        trade,
        utterance: speak(line.en, speaker),
      });
    },

    choose: (optionId) => {
      const negotiation = openTrade();
      if (negotiation) return chooseInTrade(negotiation, optionId);
      const now = openFloor();
      if (now) {
        if (now.step === 'listen' || !now.options.includes(optionId)) return;
        const { moods, missed, progress } = get();
        const { said, proof, ...change } = (now.step === 'open' ? tryOpener : makePoint)(now, moods, optionId);
        if (proof) keep(recordAnswer(progress, proof.phrase, proof.isKnown, Date.now()));
        const { speaker, line } = change.feedback.reaction!;
        set({
          ...change,
          missed: !proof || proof.isKnown || missed.includes(proof.phrase) ? missed : [...missed, proof.phrase],
          utterance: said === null ? speak(line.en, speaker) : speak(said, 'you'),
        });
        return;
      }
      const round = openRound();
      if (!round || !('options' in round)) return;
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
      }, { trap: option.trap });
    },

    ask: (questionId) => {
      const round = openAsk();
      const { asked, moods } = get();
      const question = round?.questions.find((q) => q.id === questionId);
      if (!round || !question || asked.includes(question) || asked.length >= MAX_QUESTIONS) return;
      const { kind, correct, said, reaction } = question;
      set({
        asked: [...asked, question],
        moods: correct ? moods : moodsAfter(round.speaker, -1),
        // A mistake is not worth hearing, so there you only hear what they say to it.
        utterance: kind === 'trap' ? speak(reaction.line.en, round.speaker) : speak(said[0], 'you'),
      });
    },

    commit: (commitmentId) => {
      const round = openAsk();
      const commitment = round?.commitments.find((one) => one.id === commitmentId);
      if (!round || !commitment) return;
      const { text, correct, why, reaction } = commitment;
      const { speaker } = round;
      // The English is always right, so no phrase moves, and a promise that does not fit cannot be repaired.
      get().remember(round.id, howItWent(round, get().asked, correct));
      set({
        feedback: { correct, answer: text, phraseId: null, why, reaction: { speaker, line: reaction } },
        moods: moodsAfter(speaker, correct ? 1 : -1),
        utterance: speak(text, 'you'),
      });
    },

    keepListening: () => {
      const floor = openFloor();
      if (floor && floor.step !== 'point') showFloor(listenOn(floor));
    },

    stepIn: () => {
      const floor = openFloor();
      if (floor?.step === 'listen') showFloor(stepIn(floor, Math.random));
    },

    placeTile: (tileId, at) => {
      if (!openBuild()?.tiles.some((t) => t.id === tileId)) return;
      const others = get().built.filter((id) => id !== tileId);
      set({ built: others.toSpliced(at ?? others.length, 0, tileId) });
    },

    removeTile: (tileId) => {
      if (openBuild()) set({ built: get().built.filter((id) => id !== tileId) });
    },

    toggle: (pieceId) => {
      const round = openTune();
      const { pieces } = get();
      if (!round || !piecesOf(round).some((piece) => piece.id === pieceId)) return;
      set({ pieces: pieces.includes(pieceId) ? pieces.filter((id) => id !== pieceId) : [...pieces, pieceId] });
    },

    say: () => {
      const tune = openTune();
      if (tune) {
        const { speaker, lands, outcomes } = tune;
        const answer = sentenceOf(tune, get().pieces);
        const landing = landingOf(tune, get().pieces);
        const { say, why } = outcomes[landing]!;
        const correct = landing === 'lands';
        // The English is always right, so no phrase moves, and there is nothing to repair.
        get().remember(tune.id, landing);
        return set({
          feedback: { correct, answer, phraseId: null, why, reaction: { speaker, line: say } },
          moods: moodsAfter(speaker, correct ? 1 : -1),
          // One that does not land is not worth hearing: they react, and then you hear one that does.
          utterance: speak(correct ? answer : lands[0], 'you'),
        });
      }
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
      }, { trap: trap?.kind });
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
        { trap: trap?.kind, isKnown },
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
      const { screen, situation, mode, rounds, index, moods, feedback, progress, tale, floor, trade } = get();
      if (screen !== 'meeting' || !feedback) return;
      if (floor) return showFloor(goOn(floor, Math.random));
      if (trade) return showTrade(goOnTrade(trade, Math.random));
      const round = rounds[index + 1];
      if (round) {
        set({ index: index + 1, built: [], revealed: [], asked: [], pieces: [], feedback: null, repair: null, utterance: speak(round.line.en, round.speaker) });
        return;
      }
      if (mode === 'dream') {
        const ending = endingFor(turnOver(moods));
        keep(recordEvent(progress, DREAM, ending, Date.now()));
        return set({ screen: 'result', ending, utterance: null });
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
      set({ screen: 'result', ending, repair: null, utterance: null });
    },

    repeat: () => {
      const { utterance } = get();
      const floor = openFloor();
      const trade = openTrade();
      if (floor || trade) {
        const { speaker, line } = trade ? trade.heard : heardIn(floor!);
        return set({ utterance: speak(line.en, speaker) });
      }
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
