/** "Ask first": somebody wants a promise and says it vaguely. Ask what they mean before you commit. Pure: chance comes from outside. */
import content from '../content/scenes/ask-first.json';
import type { AskScene } from './askSchema';
import type { Bilingual } from './schema';
import { shuffle } from './session';
import type { AskQuestion, AskRound, Progress } from './types';

const scenes = content.scenes as unknown as AskScene[];

/** After more than this it is an interview. */
export const MAX_QUESTIONS = 2;

export const askScenes = (situationId: string) => scenes.filter((scene) => scene.situation === situationId);
/** How a scene is written into the diary. It is also the id of its round. */
export const askEvent = (sceneId: string) => `ask-${sceneId}`;

export function makeAsk(scene: AskScene, random: () => number): AskRound {
  const { speaker, useful, trap, idle, best, poor } = scene;
  const id = askEvent(scene.id);
  const reacts = ({ reaction }: { reaction: { say: Bilingual } }) => ({ speaker, line: reaction.say });
  const questions: Omit<AskQuestion, 'id'>[] = [
    ...useful.map((one) => ({ kind: 'useful' as const, correct: true, said: [one.say], reaction: reacts(one), note: one.note, why: one.why })),
    { kind: 'trap', correct: false, said: [trap.text], reaction: reacts(trap), note: trap.note, why: null },
    { kind: 'idle', correct: true, said: [idle.say], reaction: reacts(idle), note: idle.note, why: null },
  ];
  const commitments = [
    { ...best, correct: true, ignores: null },
    ...poor.map((one, i) => ({ ...one, correct: false, ignores: useful[i].say })),
  ];
  return {
    id,
    kind: 'ask',
    phraseId: null,
    speaker,
    line: scene.line.say,
    isReturn: false,
    aim: scene.aim,
    questions: shuffle(questions, random).map((question, i) => ({ id: `${id}-question-${i}`, ...question })),
    commitments: shuffle(commitments, random).map(({ say, correct, ignores, why, reaction }, i) => ({
      id: `${id}-${i}`,
      text: say,
      correct,
      ignores,
      why,
      reaction: reaction.say,
    })),
  };
}

/** The scene played least often, then the one played longest ago. Null if this situation has none. */
export function planAsk(situationId: string, { diary }: Progress, random: () => number): AskRound | null {
  const played = (scene: AskScene) => diary[askEvent(scene.id)] ?? { times: 0, at: 0 };
  const [scene] = shuffle(askScenes(situationId), random).sort((a, b) => played(a).times - played(b).times || played(a).at - played(b).at);
  return scene ? makeAsk(scene, random) : null;
}

const usefulIn = (round: AskRound) => round.questions.filter((question) => question.kind === 'useful');
const missing = (round: AskRound, asked: AskQuestion[]) => usefulIn(round).filter((question) => !asked.includes(question));
const chosenIn = (round: AskRound, answer: string) => round.commitments.find((one) => one.text === answer)!;
/** The question whose answer speaks against this commitment. */
const ignoredBy = (round: AskRound, answer: string) => usefulIn(round).find((question) => question.said[0] === chosenIn(round, answer).ignores);

/** How it went, for the diary: you knew, you guessed right, or it did not fit. */
export const howItWent = (round: AskRound, asked: AskQuestion[], correct: boolean) =>
  !correct ? 'poor' : missing(round, asked).length > 0 ? 'guessed' : 'informed';

export function verdictOnAsk(round: AskRound, asked: AskQuestion[], answer: string): Bilingual {
  const ignored = ignoredBy(round, answer);
  if (ignored) {
    return asked.includes(ignored)
      ? { en: 'You already knew better', tr: 'Oysa cevabını almıştın' }
      : { en: 'You promised too early', tr: 'Söz vermekte acele ettin' };
  }
  return missing(round, asked).length > 0
    ? { en: 'Right, with some luck', tr: 'Tuttu ama biraz da şans' }
    : { en: 'You asked first, and it paid off', tr: 'Önce sordun, iyi de ettin' };
}

/** What to take along. `questions` show their fact too if `isNews`: you did not ask for it, or did not use it. */
export function lessonOf(round: AskRound, asked: AskQuestion[], answer: string): { title: Bilingual; questions: AskQuestion[]; isNews: boolean } {
  const ignored = ignoredBy(round, answer);
  if (ignored) {
    const title = asked.includes(ignored)
      ? { en: 'You asked, but did not use the answer:', tr: 'Sordun ama cevabı kullanmadın:' }
      : { en: 'This question would have told you:', tr: 'Şunu sorsan öğrenirdin:' };
    return { title, questions: [ignored], isNews: true };
  }
  const unasked = missing(round, asked);
  return unasked.length > 0
    ? { title: { en: 'To be sure, ask:', tr: 'Emin olmak için şunu sor:' }, questions: unasked, isNews: true }
    : { title: { en: 'Two questions worth keeping:', tr: 'Aklında kalsın, iki iyi soru:' }, questions: usefulIn(round), isNews: false };
}

/** What may be said next, the likeliest first. `voice` is a cast id or 'you'. */
export function askLines(round: AskRound, asked: AskQuestion[]): { text: string; voice: string }[] {
  const { speaker } = round;
  const isOpen = asked.length < MAX_QUESTIONS;
  const questions = isOpen ? round.questions.filter((question) => !asked.includes(question)) : [];
  const last = { useful: 0, idle: 1, trap: 2 };
  return [
    ...questions
      .toSorted((a, b) => last[a.kind] - last[b.kind])
      .flatMap(({ kind, said, reaction }) => [...(kind === 'trap' ? [] : [{ text: said[0], voice: 'you' }]), { text: reaction.line.en, voice: speaker }]),
    ...round.commitments
      .toSorted((a, b) => Number(b.correct) - Number(a.correct))
      .flatMap(({ text, reaction }) => [
        { text, voice: 'you' },
        { text: reaction.en, voice: speaker },
      ]),
  ];
}
