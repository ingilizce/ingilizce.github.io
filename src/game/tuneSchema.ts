/** Shape of src/content/scenes/tune.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });

const piece = z.strictObject({
  id,
  /** Brings its own commas along. */
  text,
  /** Above 0 it softens, below 0 it sharpens: as this listener hears it, here and now. */
  weight: z.number().int(),
  /**
   * `needed`: this listener waits for it; one of them is enough.
   * `spoiler`: it fits badly here for a reason that has nothing to do with hard or soft, so no face shows it.
   */
  kind: z.enum(['plain', 'needed', 'spoiler']),
  /** What it does to the sentence. */
  does: bilingual,
});
/** What they say to it, and why it went like that. */
const outcome = spoken.extend({ why: bilingual });

export const tuneSchema = z.strictObject({
  scenes: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `tune-<id>`. */
      id,
      situation: id,
      listener: id,
      /** True when the moment counts more than how the listener usually likes it. */
      stakes: z.boolean(),
      line: spoken,
      intent: bilingual,
      /** In order: plain text is always there, pieces can be switched on. Every combination must be correct English. */
      sentence: z.array(z.union([text, piece])),
      /** Between these two, the weights together sound right: below it is too hard, above it too soft. */
      range: z.tuple([z.number().int(), z.number().int()]),
      /** Every sentence that lands well, because only these are spoken in your voice. The first is the one worth keeping. */
      lands: z.array(z.strictObject({ say: text })).min(2),
      /** Those the pieces can lead to. */
      outcomes: z.strictObject({
        lands: outcome,
        hard: outcome.optional(),
        soft: outcome.optional(),
        spoilt: outcome,
        missing: outcome.optional(),
      }),
    }),
  ),
});

export type TuneScene = z.infer<typeof tuneSchema>['scenes'][number];
export type TunePiece = z.infer<typeof piece>;
/** How a sentence goes down: too hard, too soft, with a piece that fits badly, without what this listener needs, or well. */
export type Landing = keyof TuneScene['outcomes'];
