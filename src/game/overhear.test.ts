import { describe, expect, it } from 'vitest';
import json from '../content/scenes/overheard.json';
import forest from '../scenes/forest.json';
import { bushes, centreOf } from '../scenes/hideouts';
import { canStep, findPath, heightAt } from '../scenes/walk';
import { folk } from './content';
import { places as leafPlaces } from './leaves';
import { RIGHT, answersTo, diaryKey, gazeOf, pickScene, scenesAt, spotNear } from './overhear';
import { overheardSchema } from './overhearSchema';
import { emptyProgress, recordEvent } from './progress';
import { tableSituation } from '../stores/world';

const { places, spots, scenes } = overheardSchema.parse(json);
const expectUnique = (values: string[]) => expect(values).toEqual([...new Set(values)]);

describe('hiding places', () => {
  const standing: Record<string, number[]> = Object.fromEntries([
    ...tableSituation.cast.map(({ id, seat }) => [id, forest.seats[['left', 'middle', 'right'].indexOf(seat)]]),
    ...folk.map(({ id, animal }) => [id, forest.folk[animal as keyof typeof forest.folk]]),
  ]);

  it('have ids of their own', () => {
    expectUnique([...spots, ...places, ...folk, ...tableSituation.cast, { id: 'meeting' }].map((one) => one.id));
    for (const { place } of spots) expect(places.map((one) => one.id)).toContain(place);
    for (const { id } of places) expect(spots.map((one) => one.place)).toContain(id);
  });

  it.each(spots)('$id can be reached on foot, also with the bushes in the way', ({ id, at: [x, z] }) => {
    expect(canStep({ x, z }, x, z)).toBe(true);
    const end = findPath({ x: forest.spawn[0], z: forest.spawn[1] }, { x, z }).at(-1)!;
    expect(spotNear(end.x, end.z)).toBe(id);
  });

  it.each(spots)('$id is near nothing else, but within earshot', ({ id, place, at: [x, z] }) => {
    const from = ([a, b]: number[]) => Math.hypot(a - x, b - z);
    // From Player.tsx: 1.6 m to a neighbour, 3.6 to the frog in his boat, 2.3 to the table. SPOT_REACH is 0.8.
    for (const { animal } of folk) expect(from(forest.folk[animal as keyof typeof forest.folk])).toBeGreaterThan((animal === 'frog' ? 3.6 : 1.6) + 0.8);
    expect(from(forest.clearing)).toBeGreaterThan(2.3 + 0.8);
    for (const { at } of leafPlaces) expect(from(at)).toBeGreaterThan(3);
    for (const other of spots) if (other.id !== id) expect(from(other.at)).toBeGreaterThan(3);
    for (const who of places.find((one) => one.id === place)!.people) expect(from(standing[who])).toBeLessThan(4.7);
  });

  it.each(bushes)('$id is between you and them, on dry ground', ({ id, place, middle, shrubs }) => {
    const [x, z] = spots.find((one) => one.id === id)!.at;
    const { x: toX, z: toZ } = centreOf(place);
    const around = Math.hypot(middle.x - x, middle.z - z) + Math.hypot(toX - middle.x, toZ - middle.z);
    expect(around).toBeCloseTo(Math.hypot(toX - x, toZ - z), 5);
    for (const shrub of shrubs) {
      expect(Math.abs(heightAt(shrub.x, shrub.z) - heightAt(x, z))).toBeLessThan(0.3);
      for (const [a, b, r] of forest.blocks) expect(Math.hypot(a - shrub.x, b - shrub.z)).toBeGreaterThan(r + 0.2);
    }
  });
});

describe('overheard scenes', () => {
  it('have unique ids, and every place has a few', () => {
    expectUnique(scenes.map((one) => one.id));
    for (const { id } of places) expect(scenesAt(id).length).toBeGreaterThanOrEqual(3);
  });

  describe.each(scenes)('$id', (scene) => {
    const { people } = places.find((one) => one.id === scene.place)!;
    const said = [...scene.lines, ...scene.caught];

    it('is spoken only by people who are there, and by at least two', () => {
      for (const { who } of said) expect(people).toContain(who);
      expect(new Set(scene.lines.map(({ who }) => who)).size).toBeGreaterThan(1);
    });

    it('hangs on one of its lines, said only once', () => {
      expect(scene.lines[scene.key]).toBeDefined();
      expectUnique(said.map(({ say }) => say.en));
    });

    it('fits on the screen', () => {
      for (const { say } of scene.lines) for (const text of [say.en, say.tr]) expect(text.length).toBeLessThanOrEqual(90);
      for (const { say } of scene.caught) for (const text of [say.en, say.tr]) expect(text.length).toBeLessThanOrEqual(70);
      for (const question of [0, 1] as const) for (const { text } of answersTo(scene, question)) expect(text.length).toBeLessThanOrEqual(45);
    });

    it('is never about you: they do not know that you are there', () => {
      expect(JSON.stringify(scene)).not.toMatch(/[{]name[}]/);
    });

    it('has three different answers to each question, and a reason against the wrong ones', () => {
      for (const question of [0, 1] as const) {
        const answers = answersTo(scene, question);
        expect(answers).toHaveLength(3);
        expectUnique(answers.map(({ text }) => text.toLowerCase()));
        expect(answers.findIndex(({ why }) => !why)).toBe(RIGHT);
      }
    });
  });
});

describe('which scene is next', () => {
  it('is one nobody has heard, in the order of the file', () => {
    const [first, second] = scenesAt('table');
    expect(pickScene('table', emptyProgress())).toBe(first);
    expect(pickScene('table', recordEvent(emptyProgress(), diaryKey(first), 'missed', 5))).toBe(second);
  });

  it('is the one heard longest ago when all are known', () => {
    const all = scenesAt('post');
    const times = [30, 10, 20];
    const progress = all.reduce((sum, scene, i) => recordEvent(sum, diaryKey(scene), 'understood', times[i]), emptyProgress());
    expect(pickScene('post', progress)).toBe(all[1]);
  });
});

it('lets people look at whoever talks, and the speaker at whoever is meant', () => {
  const [scene] = scenesAt('table');
  // victor, maya, victor, helen ...
  expect(gazeOf(scene, -1, 'helen')).toBe('victor');
  expect(gazeOf(scene, 0, 'victor')).toBe('maya');
  expect(gazeOf(scene, 3, 'maya')).toBe('helen');
  expect(gazeOf(scene, 3, 'helen')).toBe('victor');
});
