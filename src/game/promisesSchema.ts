/** Shape of src/content/scenes/promises.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });
/** Good English of yours, so it is said out loud too: what it commits you to, and how they take it. */
const yours = z.strictObject({ say: text, why: bilingual, reaction: spoken });

const requestSchema = z.strictObject({
  /** Permanent: the diary refers to it as `promise-<id>`. */
  id,
  /** Cast id: who asks. */
  who: id,
  /** Folk id: who has the thing. */
  from: id,
  item: bilingual,
  ask: spoken,
  firm: yours,
  loose: yours,
  no: yours,
  /** A real mistake, or a promise by accident. `means` is what they hear. */
  trap: z.strictObject({ text, means: z.enum(['firm', 'declined']), why: bilingual, reaction: spoken }),
  /** What the neighbour says when you fetch it. */
  hand: spoken,
  /** When you bring it, and once more at a later meeting. */
  kept: spoken,
  warm: spoken,
  /** When you have not brought it, by what you promised. `loose` is the mildest. */
  due: z.strictObject({ firm: spoken, loose: spoken, moved: spoken }),
  /** Two good ways to move the date, once. */
  'ask-time': yours,
  honest: yours,
  /** Must also fit after the date has moved, when `firm` answers it. */
  bad: z.strictObject({
    kind: z.enum(['excuse', 'sorry', 'word-for-word']),
    text,
    why: bilingual,
    reaction: z.strictObject({ firm: spoken, loose: spoken }),
  }),
  /** After the new date: the truth, or an attempt to move it again. */
  admit: yours,
  again: yours,
  /** After a month: they have long found another way. */
  late: spoken,
});

export const promisesSchema = z.strictObject({
  /** The neighbours who have something: how Turkish says "at theirs" and "from them". */
  places: z.record(id, z.strictObject({ locative: text, ablative: text })),
  requests: z.array(requestSchema).length(6),
});

export type Promises = z.infer<typeof promisesSchema>;
export type Request = Promises['requests'][number];
