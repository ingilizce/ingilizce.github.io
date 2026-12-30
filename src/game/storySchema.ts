/** Shape of a branching meeting in src/content/scenes/story-<id>.json. Like schema.ts, it runs in tests only; the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** Everything spoken sits under `say`, so that the voices find it. */
const spoken = z.strictObject({ say: bilingual });

/** What has been decided or said so far. At the end there is also `room`, worked out from the moods: 'angry' or 'calm'. */
const facts = z.record(id, id);
/** All of these facts, with any of the values given. A list means: any of these. Without a condition it always holds. */
const fits = z.record(id, z.union([id, z.array(id).min(2)]));
const when = z.union([fits, z.array(fits).min(2)]).optional();

const common = {
  why: bilingual,
  /** What the person you answered says back. */
  reaction: spoken,
  changes: facts.optional(),
  /** People whose mood changes in another way than usual. The speaker's usual change does not need to be here. */
  moods: z.record(id, z.union([z.literal(-1), z.literal(1)])).optional(),
  /** Without it, the turn's own `next` counts. */
  next: id.optional(),
};

export const storyOptionSchema = z.union([
  /** A phrase of the situation. The best answer, unless it is marked as costly. */
  z.strictObject({ phrase: id, costly: z.literal(true).optional(), ...common }),
  /** Good English that a competent speaker could defend, but it costs something. */
  z.strictObject({ say: text, ...common }),
  /** A real mistake or habit. */
  z.strictObject({ text, trap: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word']), ...common }),
]);

export const storySchema = z.strictObject({
  /** Permanent: the diary keeps the last ending under it. */
  id,
  situation: id,
  title: bilingual,
  brief: bilingual,
  goal: bilingual,
  /** The facts that are shown during the meeting, in this order, and each value in words. */
  table: z.record(id, z.record(id, bilingual)),
  start: z.strictObject({ turn: id, facts }),
  turns: z.array(
    z.strictObject({
      id,
      speaker: id,
      /** The first line that fits is said. */
      lines: z.array(spoken.extend({ when })).min(1),
      options: z.array(storyOptionSchema).length(3),
      /** Where it goes from here, whatever the answer: the first that fits. */
      next: z.array(z.strictObject({ when, turn: id })).min(1).optional(),
    }),
  ),
  /** The first that fits. The last one has no condition. */
  endings: z.array(
    z.strictObject({
      /** Permanent, like the story's own id. */
      id,
      when,
      mood: z.enum(['great', 'okay', 'bad']),
      headline: bilingual,
      story: bilingual,
      /** What can be seen in the forest from now on. */
      place: bilingual,
      /** One more sentence, about the reason: the first that fits. */
      notes: z.array(bilingual.extend({ when })),
    }),
  ),
  /** The last sentence: something you did comes back. The first that fits. */
  echoes: z.array(bilingual.extend({ when })),
});

export type Story = z.infer<typeof storySchema>;
export type StoryTurn = Story['turns'][number];
export type StoryOption = z.infer<typeof storyOptionSchema>;
export type Facts = z.infer<typeof facts>;
export type When = z.infer<typeof when>;
