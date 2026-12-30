/** Take the floor: the others talk to each other, nobody asks you, and you choose the moment and the words to get in. Pure: chance comes from outside. */
import content from '../content/scenes/floor.json';
import { findSituation } from './content';
import type { Cue, FloorContent, FloorEnding, FloorLine, FloorNote, FloorScene, Opener, Point } from './floorSchema';
import type { Bilingual } from './schema';
import { shuffle } from './session';
import type { Ending, Feedback, Floor, Mood } from './types';

type Random = () => number;
type Moods = Record<string, Mood>;

const { openers, people, notes, scenes } = content as unknown as FloorContent;

/** The scene that is played with this situation, if there is one. */
export const findFloor = (situationId: string | undefined): FloorScene | null => scenes.find((one) => one.situation === situationId) ?? null;
/** What the diary calls it. */
export const floorEvent = ({ id }: Pick<FloorScene, 'id'>) => `floor-${id}`;

const sceneOf = (floor: Floor): FloorScene => scenes.find((one) => one.id === floor.scene)!;
const lineAt = (floor: Floor): FloorLine => sceneOf(floor).lines[floor.line];
export const findOpener = (id: string): Opener => openers.find((one) => one.id === id)!;

const textOfPhrase = (scene: FloorScene, id: string) => findSituation(scene.situation)!.phrases.find((p) => p.id === id)!.text;
/** Your words on the screen. */
const wordsOf = (scene: FloorScene, one: Opener | Point) => ('trap' in one ? one.text : (one.say ?? textOfPhrase(scene, one.phrase!)));

/** From this price on they only listen with one ear. */
const DEAR = 2;

export type Entry = {
  /** You have the floor; if not, they go on talking. */
  isIn: boolean;
  /** Moods it costs: 1 is one person's, more is the whole table's or somebody's patience. */
  price: number;
};

/** The one line that may break into a sentence, if it is true. */
export const URGENT = 'cant-wait';

/** What an opener does at a moment. */
export function enter(opener: Opener, cue: Cue): Entry {
  const isBlunt = 'trap' in opener && opener.trap === 'too-blunt';
  if ('trap' in opener && !isBlunt) return { isIn: false, price: 0 };
  const rude = isBlunt ? 1 : 0;
  if (cue === 'closed') return isBlunt || ('reopens' in opener && opener.reopens) ? { isIn: true, price: DEAR + rude } : { isIn: false, price: 0 };
  if (cue === 'mid') return { isIn: true, price: 1 + rude };
  // Whoever does not say that it is urgent is asked to wait.
  if (cue === 'urgent') return { isIn: isBlunt || opener.id === URGENT, price: rude };
  return { isIn: true, price: rude };
}

/** The right words at the right moment: nobody minds, or the subject was closed and this is the way back. */
const isRight = (opener: Opener, cue: Cue) => {
  const { isIn, price } = enter(opener, cue);
  return !('trap' in opener) && isIn && (price === 0 || cue === 'closed');
};
/** A moment at which one can come in without paying for it. */
export const isFree = (cue: Cue) => cue !== 'mid' && cue !== 'closed';

const lastTry = (floor: Floor) => floor.tries.at(-1);
/** How you got in, or null as long as you have not. */
export function entryOf(floor: Floor): (Entry & { opener: Opener; cue: Cue }) | null {
  const last = lastTry(floor);
  if (!last) return null;
  const opener = findOpener(last.opener);
  const { cue } = sceneOf(floor).lines[last.line];
  const entry = enter(opener, cue);
  return entry.isIn ? { ...entry, opener, cue } : null;
}

function reactionTo(floor: Floor, opener: Opener): { speaker: string; line: Bilingual } {
  const { speaker, cue } = lineAt(floor);
  const { yields, cross, reopens, over, moved } = people[speaker];
  const { isIn, price } = enter(opener, cue);
  const usual = isIn
    ? price === 0 ? yields : cue === 'closed' ? reopens : cross
    : 'trap' in opener || cue !== 'closed' ? over[floor.tries.length % over.length] : moved;
  return { speaker, line: (opener.reaction ?? usual).say };
}

/** Too little left of their goodwill for a good point to change everything. */
export const isDear = (floor: Floor) => (entryOf(floor)?.price ?? 0) >= DEAR;
function answerTo(floor: Floor, point: Point): { speaker: string; line: Bilingual } {
  const { who, say } = 'late' in point && isDear(floor) ? point.late : point.reaction;
  return { speaker: who, line: say };
}

export const beginFloor = (scene: FloorScene): Floor => ({ scene: scene.id, line: 0, step: 'listen', options: [], tries: [], point: null, used: [], ending: null });

/** The last thing the others have said, while nothing is answered: a line of theirs, or the word they gave you. */
export function heardIn(floor: Floor): { speaker: string; line: Bilingual } {
  const last = lastTry(floor);
  if (floor.step === 'point' && last) return reactionTo({ ...floor, tries: floor.tries.slice(0, -1) }, findOpener(last.opener));
  const { speaker, say } = lineAt(floor);
  return { speaker, line: say };
}

/** What can be chosen now, in the order it is shown. */
export function floorOptions(floor: Floor): { id: string; text: string }[] {
  const scene = sceneOf(floor);
  return floor.options.map((id) => ({ id, text: wordsOf(scene, floor.step === 'point' ? scene.points[Number(id)] : findOpener(id)) }));
}

/** You take a breath: the ways to begin, in any order. */
export const stepIn = (floor: Floor, random: Random): Floor => ({ ...floor, step: 'open', options: shuffle([...lineAt(floor).openers], random) });

const lastLine = (floor: Floor) => sceneOf(floor).lines.length - 1;
/** They go on: to the next line, or to the end without you. */
export const listenOn = (floor: Floor): Floor => (floor.line < lastLine(floor) ? { ...floor, line: floor.line + 1, step: 'listen', options: [] } : finish(floor));

const finish = (floor: Floor): Floor => ({ ...floor, ending: endingOf(floor) });

const lower = (mood: Mood, by: number) => Math.max(-2, mood - by) as Mood;

type Answered = {
  floor: Floor;
  moods: Moods;
  /** `correct` is what their faces show: it cost nobody anything. */
  feedback: Feedback;
  /** What is heard in your voice. Null after a poor opener: then only they are heard. */
  said: string | null;
  /** The phrase this says something about, and whether you knew it. */
  proof: { phrase: string; isKnown: boolean } | null;
};

/** Everything that follows from choosing an opener. */
export function tryOpener(floor: Floor, moods: Moods, id: string): Answered {
  const scene = sceneOf(floor);
  const { speaker, cue, openers: offered } = lineAt(floor);
  const opener = findOpener(id);
  const { isIn, price } = enter(opener, cue);
  const isTrap = 'trap' in opener;
  const right = isRight(opener, cue);
  const needed = offered.map(findOpener).find((one) => 'phrase' in one && one.phrase && isRight(one, cue)) as { phrase: string } | undefined;
  const phrase = 'phrase' in opener ? opener.phrase : undefined;
  // Opening a closed subject again is felt by everybody, and what is rude on top by the one you spoke to.
  const lowered = Object.entries(moods).map(([who, mood]) => [who, lower(mood, cue === 'closed' && price ? 1 + (who === speaker ? price - DEAR : 0) : who === speaker ? price : 0)]);
  const text = wordsOf(scene, opener);
  return {
    floor: { ...floor, tries: [...floor.tries, { line: floor.line, opener: id }], used: right && phrase ? [...floor.used, phrase] : floor.used },
    moods: Object.fromEntries(lowered),
    feedback: {
      correct: isIn && price === 0,
      answer: text,
      phraseId: phrase ?? needed?.phrase ?? null,
      why: isTrap ? opener.why : opener.why[cue]!,
      reaction: reactionTo(floor, opener),
    },
    said: isTrap ? null : text,
    // Good English at the wrong moment says nothing about the phrase.
    proof: right && phrase ? { phrase, isKnown: true } : isTrap && needed ? { phrase: needed.phrase, isKnown: false } : null,
  };
}

/** Everything that follows from making your point. After a poor one you hear the one you needed. */
export function makePoint(floor: Floor, moods: Moods, id: string): Answered {
  const scene = sceneOf(floor);
  const point = scene.points[Number(id)];
  const best = bestPoint(scene);
  const isTrap = 'trap' in point;
  const reaction = answerTo(floor, point);
  const mood = moods[reaction.speaker];
  const changed = !isTrap ? (isDear(floor) ? mood : (Math.min(2, mood + 1) as Mood)) : point.trap === 'too-weak' ? mood : lower(mood, 1);
  return {
    floor: { ...floor, point: id, used: isTrap || !best.phrase ? floor.used : [...floor.used, best.phrase] },
    moods: { ...moods, [reaction.speaker]: changed },
    feedback: { correct: !isTrap && !isDear(floor), answer: wordsOf(scene, point), phraseId: best.phrase ?? null, why: point.why, reaction },
    said: best.say,
    proof: best.phrase ? { phrase: best.phrase, isKnown: !isTrap } : null,
  };
}

const bestPoint = (scene: FloorScene) => scene.points.find((point) => !('trap' in point)) as Extract<Point, { say: string }>;
/** The point you needed, once you have made another one. */
export const neededPoint = (floor: Floor) => {
  const scene = sceneOf(floor);
  return floor.point !== null && 'trap' in scene.points[Number(floor.point)] ? bestPoint(scene).say : null;
};

/** After an answer: your point, the next line, or the end. */
export function goOn(floor: Floor, random: Random): Floor {
  if (floor.point !== null) return finish(floor);
  if (!entryOf(floor)) return listenOn(floor);
  return { ...floor, step: 'point', options: shuffle(['0', '1', '2'], random) };
}

/** The moment decides as much as the words. */
export function endingOf(floor: Floor): FloorEnding {
  if (floor.point === null) return 'without';
  const isGood = !('trap' in sceneOf(floor).points[Number(floor.point)]);
  if (isDear(floor)) return isGood ? 'half' : 'without';
  return isGood ? 'changed' : 'half';
}
export const MOOD_OF: Record<FloorEnding, Ending> = { changed: 'great', half: 'okay', without: 'bad' };

/** Why it ended like that. */
export function reasonOf(floor: Floor): FloorNote {
  const entry = entryOf(floor);
  const ending = endingOf(floor);
  if (!entry || floor.point === null) return floor.tries.length ? 'unheard' : 'silent';
  if (ending === 'without') return 'both';
  if (ending === 'half') return !isDear(floor) ? 'words' : entry.cue === 'closed' ? 'late' : 'rude';
  return entry.price > 0 ? 'price' : entry.cue === 'urgent' ? 'urgent' : 'free';
}

export const headlineOf = (floor: Floor): Bilingual => sceneOf(floor).endings[endingOf(floor)].headline;

/** What came of it, and why. */
export function tellFloor(floor: Floor): Bilingual {
  const { story } = sceneOf(floor).endings[endingOf(floor)];
  const note = notes[reasonOf(floor)];
  return { en: `${story.en} ${note.en}`, tr: `${story.tr} ${note.tr}` };
}

export type Moment = FloorLine & {
  isFree: boolean;
  /** What you said there. */
  tried: string | null;
};
/**
 * The conversation once more, with its good moments. It stops where you came in;
 * if that was a bad moment and there had been no good one before, it goes on to the first good one you did not wait for.
 */
export function momentsOf(floor: Floor): Moment[] {
  const scene = sceneOf(floor);
  const heard = scene.lines.slice(0, floor.line + 1);
  const next = scene.lines.findIndex(({ cue }) => isFree(cue));
  const shown = heard.some(({ cue }) => isFree(cue)) || next < 0 ? heard : scene.lines.slice(0, next + 1);
  return shown.map((line, i) => {
    const mine = floor.tries.find((one) => one.line === i);
    return { ...line, isFree: isFree(line.cue), tried: mine ? wordsOf(scene, findOpener(mine.opener)) : null };
  });
}

/** Whom somebody at the table looks at: a cast id, or 'you'. As long as you only listen, you are not there. */
export function floorGaze(floor: Floor, id: string, isAnswered: boolean): string {
  const last = lastTry(floor);
  // They turned away again.
  const isIgnored = isAnswered && floor.point === null && !!last && !entryOf(floor);
  if (floor.step !== 'listen' && !isIgnored) return 'you';
  const { speaker, to } = lineAt(floor);
  return id === speaker ? to : speaker;
}

/** What may be said next, the likeliest first. `voice` is a cast id or 'you'. */
export function floorLines(floor: Floor, isAnswered: boolean): { text: string; voice: string }[] {
  const scene = sceneOf(floor);
  const say = ({ speaker, line }: { speaker: string; line: Bilingual }) => ({ text: line.en, voice: speaker });
  const mine = (one: Opener | Point) => ('trap' in one ? [] : [{ text: wordsOf(scene, one), voice: 'you' }]);
  const goodFirst = <T extends Opener | Point>(list: T[]) => list.toSorted((a, b) => Number('trap' in a) - Number('trap' in b));
  const next = floor.line < lastLine(floor) ? [say(heardIn({ ...floor, line: floor.line + 1, step: 'listen' }))] : [];
  const begin = goodFirst(lineAt(floor).openers.map(findOpener)).flatMap((one) => [...mine(one), say(reactionTo(floor, one))]);
  const points = goodFirst(scene.points).flatMap((one) => [...mine(one), say(answerTo(floor, one))]);
  if (isAnswered) return floor.point !== null ? [] : entryOf(floor) ? points : next;
  const lines = floor.step === 'point' ? points : floor.step === 'open' ? [...begin, ...next] : [...next, ...begin];
  return lines.filter(({ text }, i) => lines.findIndex((line) => line.text === text) === i);
}
