/** Vocabulary and grammar of the lesson. Pure data and functions, no React. */

export const MOVABLES = ['cat', 'ball', 'cup'] as const;
export const ANCHORS = ['box', 'table', 'chair'] as const;
export const PREPS = ['in', 'on', 'under', 'next to'] as const;

export type Movable = (typeof MOVABLES)[number];
export type Anchor = (typeof ANCHORS)[number];
export type Noun = Movable | Anchor;
export type Prep = (typeof PREPS)[number];
export type Spot = { prep: Prep; anchor: Anchor };
export type Command = Spot & { movable: Movable };

export const NOUNS: readonly Noun[] = [...MOVABLES, ...ANCHORS];

/** Every place that physically exists. "in the table" does not. */
export const SPOTS: readonly Spot[] = [
  { prep: 'in', anchor: 'box' },
  { prep: 'next to', anchor: 'box' },
  { prep: 'on', anchor: 'table' },
  { prep: 'under', anchor: 'table' },
  { prep: 'next to', anchor: 'table' },
  { prep: 'on', anchor: 'chair' },
  { prep: 'under', anchor: 'chair' },
  { prep: 'next to', anchor: 'chair' },
];

export const sameSpot = (a: Spot | null, b: Spot | null) =>
  a === b || (!!a && !!b && a.prep === b.prep && a.anchor === b.anchor);
export const isSpot = (s: Spot) => SPOTS.some((x) => sameSpot(x, s));

/** A word is always printed in the colour of its 3D object. */
export const COLORS: Record<Noun, string> = {
  cat: '#e8772e',
  ball: '#d63a4a',
  cup: '#f2c12e',
  box: '#b98552',
  table: '#2f6fb0',
  chair: '#7a4fa3',
};

export const TR_NOUN: Record<Noun, string> = {
  cat: 'kedi',
  ball: 'top',
  cup: 'fincan',
  box: 'kutu',
  table: 'masa',
  chair: 'sandalye',
};
export const TR_PREP: Record<Prep, string> = {
  in: 'içinde',
  on: 'üstünde',
  under: 'altında',
  'next to': 'yanında',
};
const TR_ACCUSATIVE: Record<Movable, string> = { cat: 'Kediyi', ball: 'Topu', cup: 'Fincanı' };
const TR_GENITIVE: Record<Anchor, string> = { box: 'kutunun', table: 'masanın', chair: 'sandalyenin' };
const TR_TOWARD: Record<Prep, string> = { in: 'içine', on: 'üstüne', under: 'altına', 'next to': 'yanına' };
const TR_SUBJECT: Record<Movable, string> = { cat: 'Kedi', ball: 'Top', cup: 'Fincan' };

export const describe = (c: Command) => `The ${c.movable} is ${c.prep} the ${c.anchor}.`;
export const command = (c: Command) => `Put the ${c.movable} ${c.prep} the ${c.anchor}.`;
export const describeTr = (c: Command) =>
  `${TR_SUBJECT[c.movable]} ${TR_GENITIVE[c.anchor]} ${TR_PREP[c.prep]}.`;
export const commandTr = (c: Command) =>
  `${TR_ACCUSATIVE[c.movable]} ${TR_GENITIVE[c.anchor]} ${TR_TOWARD[c.prep]} koy.`;

export const LISTEN_TASKS: readonly Command[] = [
  { movable: 'cat', prep: 'in', anchor: 'box' },
  { movable: 'ball', prep: 'under', anchor: 'table' },
  { movable: 'cup', prep: 'on', anchor: 'chair' },
  { movable: 'cat', prep: 'next to', anchor: 'chair' },
  { movable: 'cup', prep: 'on', anchor: 'table' },
];
export const SAY_TASKS: readonly Command[] = [
  { movable: 'cup', prep: 'on', anchor: 'table' },
  { movable: 'ball', prep: 'in', anchor: 'box' },
  { movable: 'cat', prep: 'under', anchor: 'chair' },
  { movable: 'ball', prep: 'next to', anchor: 'table' },
];
