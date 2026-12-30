/** "Soften or sharpen": one sentence, and pieces to switch on and off until it lands well. Pure: chance comes from outside. */
import content from '../content/scenes/tune.json';
import type { Bilingual } from './schema';
import { shuffle } from './session';
import type { Landing, TunePiece, TuneScene } from './tuneSchema';
import type { GameState, Progress, TuneRound } from './types';

const scenes = content.scenes as unknown as TuneScene[];

export const tuneScenes = (situationId: string) => scenes.filter((scene) => scene.situation === situationId);
/** How a scene is written into the diary. It is also the id of its round. */
export const tuneEvent = (sceneId: string) => `tune-${sceneId}`;

export function makeTune({ id, listener, line, intent, stakes, sentence, range, lands, outcomes }: TuneScene): TuneRound {
  return {
    id: tuneEvent(id),
    kind: 'tune',
    phraseId: null,
    speaker: listener,
    line: line.say,
    isReturn: false,
    intent,
    stakes,
    sentence,
    range,
    lands: lands.map((one) => one.say),
    outcomes,
  };
}

/** The scene played least often, then the one played longest ago. Null if this situation has none. */
export function planTune(situationId: string, { diary }: Progress, random: () => number): TuneRound | null {
  const played = (scene: TuneScene) => diary[tuneEvent(scene.id)] ?? { times: 0, at: 0 };
  const [scene] = shuffle(tuneScenes(situationId), random).sort((a, b) => played(a).times - played(b).times || played(a).at - played(b).at);
  return scene ? makeTune(scene) : null;
}

type Sentence = Pick<TuneRound, 'sentence'>;

export const piecesOf = ({ sentence }: Sentence): TunePiece[] => sentence.filter((part) => typeof part !== 'string');
/** Those switched on, in the order they stand in the sentence. */
export const chosenIn = (round: Sentence, on: string[]) => piecesOf(round).filter((piece) => on.includes(piece.id));

/** The sentence with the pieces that are on. */
export const sentenceOf = ({ sentence }: Sentence, on: string[]): string =>
  sentence
    .flatMap((part) => (typeof part === 'string' ? [part] : on.includes(part.id) ? [part.text] : []))
    .join(' ')
    .replace(/ (?=[.,:])/g, '')
    .replace(/(?<=^|[.?!] )[a-z]/g, (letter) => letter.toUpperCase());

/** What the listener's face shows while you try: only how hard it sounds. */
export type Face = 'hurt' | 'listening' | 'lost';

export function faceFor(round: Pick<TuneRound, 'sentence' | 'range'>, on: string[]): Face {
  const softness = chosenIn(round, on).reduce((sum, piece) => sum + piece.weight, 0);
  const [least, most] = round.range;
  return softness < least ? 'hurt' : softness > most ? 'lost' : 'listening';
}

/** What comes of saying it. The tone counts first; the rest shows only when somebody still listens. */
export function landingOf(round: Pick<TuneRound, 'sentence' | 'range'>, on: string[]): Landing {
  const face = faceFor(round, on);
  if (face !== 'listening') return face === 'hurt' ? 'hard' : 'soft';
  const chosen = chosenIn(round, on);
  if (chosen.some((piece) => piece.kind === 'spoiler')) return 'spoilt';
  const isWaiting = piecesOf(round).some((piece) => piece.kind === 'needed') && !chosen.some((piece) => piece.kind === 'needed');
  return isWaiting ? 'missing' : 'lands';
}

/** Whose face shows what, while you still try things out. Null at any other time. */
export function trying({ screen, rounds, index, feedback, pieces }: Pick<GameState, 'screen' | 'rounds' | 'index' | 'feedback' | 'pieces'>): { who: string; face: Face } | null {
  const round = screen === 'meeting' && !feedback ? rounds[index] : null;
  return round?.kind === 'tune' ? { who: round.speaker, face: faceFor(round, pieces) } : null;
}

export function describeFace(face: Face, name: string): Bilingual {
  if (face === 'hurt') return { en: `${name} looks hurt. That sounds hard.`, tr: `${name} kırılmış görünüyor. Sert duyuluyor.` };
  if (face === 'lost') return { en: `${name} doesn't see the point. That sounds too soft.`, tr: `${name} ne demek istediğini anlamıyor. Fazla yumuşak duyuluyor.` };
  return { en: `${name} is listening. Not too hard, not too soft.`, tr: `${name} dinliyor. Ne fazla sert ne fazla yumuşak.` };
}

export function verdictOnTune(round: TuneRound, on: string[], name: string): Bilingual {
  const [en, tr] = round.stakes ? ['this moment', 'Bu an'] : [name, name];
  switch (landingOf(round, on)) {
    case 'lands':
      return { en: `Just right for ${en}`, tr: `${tr} için tam kararında` };
    case 'hard':
      return { en: `Too hard for ${en}`, tr: `${tr} için fazla sert` };
    case 'soft':
      return { en: `Too soft for ${en}`, tr: `${tr} için fazla yumuşak` };
    case 'spoilt':
      return { en: 'One piece doesn’t fit here', tr: 'Bir parça buraya uymuyor' };
    case 'missing':
      return { en: `Something is missing for ${name}`, tr: `${name} için bir şey eksik` };
  }
}

/** A sentence that lands well, other than yours. */
export const modelFor = (round: TuneRound, answer: string) => round.lands.find((text) => text !== answer)!;

/** What may be said next, the likeliest first. `voice` is a cast id or 'you'. After a poor fit you hear the first sentence that lands. */
export function tuneLines({ speaker, lands, outcomes }: TuneRound): { text: string; voice: string }[] {
  const [model, ...others] = lands;
  const order: Landing[] = ['lands', 'spoilt', 'missing', 'soft', 'hard'];
  return [
    { text: model, voice: 'you' },
    ...order.flatMap((landing) => (outcomes[landing] ? [{ text: outcomes[landing].say.en, voice: speaker }] : [])),
    ...others.map((text) => ({ text, voice: 'you' })),
  ];
}
