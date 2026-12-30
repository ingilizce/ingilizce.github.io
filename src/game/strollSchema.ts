/** Shape of src/content/scenes/strolls.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });

/** Good English of yours, so it is said out loud too. */
const yours = z.strictObject({
  say: text,
  /** The phrase it contains word for word: using it counts in the progress. */
  phrase: id.optional(),
  why: bilingual,
  reaction: spoken,
});
/** A real mistake, with `why` for the right words. */
const slip = z.strictObject({ text, why: bilingual, reaction: spoken });

const topicSchema = z.strictObject({
  id,
  /** Goes on with what your last good answer opened. Without it they need a new topic. */
  when: z.literal('good').optional(),
  line: spoken,
  replies: z.strictObject({
    /** Answers, adds something and gives the turn back. */
    good: yours,
    /** Correct, and the end of the topic. */
    dull: yours.omit({ phrase: true }),
    /** Too personal, a lecture, a complaint, or a mistake. */
    much: z.union([yours.omit({ phrase: true }), slip]),
  }),
});

const TURNS = 4;
const stages = z.array(bilingual).length(TURNS);

const strollSchema = z.strictObject({
  /** Permanent: the diary refers to it as `stroll-<id>`. */
  id,
  /** Folk id. */
  who: id,
  /** Where to, as in "with Greta, to the big stump". */
  to: bilingual,
  /** Which side of you they walk on. */
  side: z.enum(['left', 'right']),
  /** Points for you to walk through: x and z. The neighbour walks beside you. */
  route: z.array(z.tuple([z.number(), z.number()])).min(2),
  ask: spoken,
  /** Where you are at each turn and at the end, for those who read the walk instead of walking it. */
  ways: z.array(bilingual).length(TURNS + 1),
  /** What the neighbour's body says after each kind of reply, turn by turn. */
  stages: z.strictObject({ good: stages, dull: stages, much: stages }),
  /** Of each turn the first topic whose `when` fits is taken, and the last one always fits. */
  turns: z.array(z.array(topicSchema).min(1).max(2)).length(TURNS),
  exit: z.strictObject({
    /** Both invite you to stay, so every reply fits both. `early` is said when you have to go on the way. */
    arrive: spoken,
    early: spoken,
    /** Here `good` gives a reason and a warm word, `dull` is abrupt or a mistake, and `much` never ends. */
    replies: z.strictObject({ good: yours, dull: z.union([yours.omit({ phrase: true }), slip]), much: yours.omit({ phrase: true }) }),
  }),
  /** The last words, by how the whole walk went. */
  bye: z.strictObject({ close: spoken, fine: spoken, apart: spoken }),
});

export const strollsSchema = z.array(strollSchema).length(3);

export type Stroll = z.infer<typeof strollSchema>;
export type Topic = z.infer<typeof topicSchema>;
export type Kind = keyof Topic['replies'];
export type Reply = Topic['replies'][Kind] | Stroll['exit']['replies'][Kind];
export type Farewell = keyof Stroll['bye'];
