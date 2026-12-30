/** Where the bushes stand that you can hide behind: between the hiding places in overheard.json and the people there. No three.js. */
import { overheard } from '../game/overhear';
import forest from './forest.json';
import type { Point } from './walk';

const { badger, hedgehog } = forest.folk;
const CENTRES: Record<string, Point> = {
  table: { x: forest.clearing[0], z: forest.clearing[1] },
  post: { x: (badger[0] + hedgehog[0]) / 2, z: (badger[1] + hedgehog[1]) / 2 },
};
/** The middle of the people one can listen to there. */
export const centreOf = (place: string) => CENTRES[place];

/** From where you stand to the middle of the bush, and from there to its two shoulders, in metres. */
const REACH = 0.85;
const SIDE = 0.55;

export const bushes = overheard.spots.map(({ id, place, at: [x, z] }) => {
  const to = centreOf(place);
  const far = Math.hypot(to.x - x, to.z - z);
  const [dx, dz] = [(to.x - x) / far, (to.z - z) / far];
  const middle = { x: x + dx * REACH, z: z + dz * REACH };
  return {
    id,
    place,
    middle,
    /** The three round shrubs it is made of; `size` is the scale of a tree crown. Low enough to look over: the camera is often behind one. */
    shrubs: [
      { ...middle, size: 0.3 },
      { x: middle.x - dz * SIDE, z: middle.z + dx * SIDE, size: 0.25 },
      { x: middle.x + dz * SIDE, z: middle.z - dx * SIDE, size: 0.27 },
    ],
  };
});

/** What one cannot walk through: x, z and radius, like the blocks of the forest. */
export const bushBlocks = bushes.flatMap(({ shrubs }) => shrubs.map(({ x, z, size }) => [x, z, size * 1.15]));
