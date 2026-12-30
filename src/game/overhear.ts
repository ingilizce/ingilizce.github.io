/** Listening from behind a bush: which scene is next, what the questions are and who looks where. Pure, like practice.ts. */
import overheardJson from '../content/scenes/overheard.json';
import type { Overheard, OverheardScene } from './overhearSchema';
import type { Bilingual } from './schema';
import type { Progress } from './types';

export const overheard = overheardJson as unknown as Overheard;

export const findScene = (id: string): OverheardScene => overheard.scenes.find((scene) => scene.id === id)!;
export const scenesAt = (place: string) => overheard.scenes.filter((scene) => scene.place === place);
export const peopleAt = (place: string) => overheard.places.find(({ id }) => id === place)!.people;
export const diaryKey = (scene: OverheardScene) => `overheard-${scene.id}`;

/** How close to a hiding place you have to stand, in metres. */
export const SPOT_REACH = 0.8;
export const findSpot = (id: string | null) => overheard.spots.find((spot) => spot.id === id) ?? null;
/** Where one can hide here, or null. */
export const spotNear = (x: number, z: number): string | null =>
  overheard.spots.find(({ at }) => Math.hypot(at[0] - x, at[1] - z) < SPOT_REACH)?.id ?? null;

/** Scenes nobody has heard to the end come first, then the one heard longest ago. */
export function pickScene(place: string, { diary }: Progress): OverheardScene {
  const heardAt = (scene: OverheardScene) => diary[diaryKey(scene)]?.at ?? -1;
  return scenesAt(place).toSorted((a, b) => heardAt(a) - heardAt(b))[0];
}

/** The answers to a question: the right one first, then two wrong ones with the reason. */
export function answersTo(scene: OverheardScene, question: 0 | 1): { text: string; why: Bilingual | null }[] {
  const { text, wrong } = question === 0 ? scene.meaning : scene.second;
  return [{ text, why: null }, ...wrong];
}
export const RIGHT = 0;

/** Who somebody looks at while a line is said: at whoever talks, and the one who talks at whoever they answer. */
export function gazeOf({ lines }: OverheardScene, line: number, id: string): string {
  const at = Math.max(0, line);
  const speaker = lines[at].who;
  if (speaker !== id) return speaker;
  const others = [...lines.slice(0, at).toReversed(), ...lines.slice(at + 1)];
  return others.find(({ who }) => who !== id)!.who;
}
