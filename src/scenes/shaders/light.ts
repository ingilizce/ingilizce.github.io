import { Color } from 'three';

/** The weather of the story: every shader reads these, so sky, fog, water and light change together. */
export const SKIES = {
  day: { top: '#8fb4c6', low: '#dfe1ea', sun: '#fff0cf', shade: '#b9b3e6', bounce: '#c9a878', sunPower: 2.85, shadePower: 1.95, deep: '#6c83cf', mid: '#a995d6', shallow: '#d9c3d6' },
  gold: { top: '#cf8560', low: '#f3c79a', sun: '#ffc98a', shade: '#c39ac9', bounce: '#d99a63', sunPower: 2.9, shadePower: 1.5, deep: '#6a5bb8', mid: '#9a6bb8', shallow: '#e3b0ae' },
  grey: { top: '#8493a6', low: '#c3c9d2', sun: '#dfe5ee', shade: '#a3abc9', bounce: '#8f8a80', sunPower: 1.5, shadePower: 1.9, deep: '#53668f', mid: '#7f86ac', shallow: '#b4b4c4' },
} as const;
export type SkyName = keyof typeof SKIES;

const COLORS = ['top', 'low', 'sun', 'shade', 'bounce', 'deep', 'mid', 'shallow'] as const;
const POWERS = ['sunPower', 'shadePower'] as const;

const read = (name: SkyName) => ({
  ...(Object.fromEntries(COLORS.map((key) => [key, new Color(SKIES[name][key])])) as Record<(typeof COLORS)[number], Color>),
  sunPower: SKIES[name].sunPower as number,
  shadePower: SKIES[name].shadePower as number,
});
const goals = { day: read('day'), gold: read('gold'), grey: read('grey') };

/** The light right now. */
export const light = read('day');
export const time = { value: 0 };

/** Moves the light towards a sky; `amount` 1 arrives at once. Returns whether it is still changing. */
export function blendSky(name: SkyName, amount: number) {
  const goal = goals[name];
  let rest = 0;
  for (const key of COLORS) {
    light[key].lerp(goal[key], amount);
    rest = Math.max(rest, Math.abs(light[key].r - goal[key].r), Math.abs(light[key].b - goal[key].b));
  }
  for (const key of POWERS) light[key] += (goal[key] - light[key]) * amount;
  return rest > 0.004;
}
