/** Shape of src/content/scenes/floor.json. Like schema.ts, it runs in tests only; the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** Everything spoken sits under `say`, so that the voices find it. */
const spoken = z.strictObject({ say: bilingual });

/**
 * What kind of moment follows a line. The learner must be able to tell from the line itself.
 * mid: somebody still has the turn, or a question has somebody else's name on it. urgent: the same, but it cannot wait.
 * gap: a finished point. ask: a question to the whole table. closing: the last moment before the decision. closed: decided, and on to the next subject.
 */
const cue = z.enum(['mid', 'urgent', 'gap', 'ask', 'closing', 'closed']);

const openerSchema = z.union([
  z.strictObject({
    id,
    /** Your words. With a `phrase` alone, they are its text. */
    say: text.optional(),
    /** A phrase of the situation. Said at the right moment, it counts as known. */
    phrase: id.optional(),
    /** Goes back to a decision; only such a line works once it is made. */
    reopens: z.literal(true).optional(),
    /** By moment. It is only offered at these. */
    why: z.partialRecord(cue, bilingual),
    /** An answer of its own, instead of the usual one of whoever is speaking. */
    reaction: spoken.optional(),
  }),
  /** A real mistake or habit. Too blunt gets the floor and costs a mood; after all the others they go on talking. */
  z.strictObject({ id, text, trap: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word']), why: bilingual, reaction: spoken.optional() }),
]);

const answer = spoken.extend({ who: id });
const pointSchema = z.union([
  /** `late` is what they say when the way to the floor has already cost too much. */
  z.strictObject({ say: text, phrase: id.optional(), why: bilingual, reaction: answer, late: answer }),
  z.strictObject({ text, trap: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word']), why: bilingual, reaction: answer }),
]);

const lineSchema = spoken.extend({
  speaker: id,
  /** Whom they look at: a cast id, or 'you' for a question to the whole table. */
  to: id,
  cue,
  /** How one could tell. Shown at the end only. */
  clue: bilingual,
  openers: z.array(id).length(3),
});

const ending = z.strictObject({ headline: bilingual, story: bilingual });

export const floorSchema = z.strictObject({
  openers: z.array(openerSchema),
  /** What each of the three says when you step in, whatever the subject. */
  people: z.record(
    id,
    z.strictObject({
      yields: spoken,
      /** You have the floor, but you took it. */
      cross: spoken,
      /** You have opened a closed subject again. */
      reopens: spoken,
      /** They go on talking. */
      over: z.array(spoken).min(2),
      /** You asked nicely, but the subject is closed. */
      moved: spoken,
    }),
  ),
  /** One more sentence under the ending: why it came to that. */
  notes: z.record(z.enum(['free', 'urgent', 'price', 'late', 'rude', 'words', 'both', 'unheard', 'silent']), bilingual),
  scenes: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `floor-<id>`. */
      id,
      situation: id,
      title: bilingual,
      /** What you know that they do not, and why it matters. */
      brief: bilingual,
      goal: bilingual,
      lines: z.array(lineSchema).min(6).max(8),
      points: z.array(pointSchema).length(3),
      endings: z.strictObject({ changed: ending, half: ending, without: ending }),
    }),
  ),
});

export type FloorContent = z.infer<typeof floorSchema>;
export type Cue = z.infer<typeof cue>;
export type Opener = z.infer<typeof openerSchema>;
export type Point = z.infer<typeof pointSchema>;
export type FloorScene = FloorContent['scenes'][number];
export type FloorLine = FloorScene['lines'][number];
export type FloorEnding = keyof FloorScene['endings'];
export type FloorNote = keyof FloorContent['notes'];
