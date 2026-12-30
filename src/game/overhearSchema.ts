/** Shape of src/content/scenes/overheard.json. Like schema.ts it runs in tests only; the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });

/** `who` is a cast or folk id. */
const line = z.strictObject({ who: id, say: bilingual });
/** Two answers that somebody could really give, and what in the scene speaks against them. */
const wrong = z.array(z.strictObject({ text, why: bilingual })).length(2);

export const overheardSchema = z.strictObject({
  /** Where people talk among themselves. */
  places: z.array(z.strictObject({ id: z.enum(['table', 'post']), people: z.array(id).min(2), title: bilingual })),
  /** Where you hide: x and z of where you stand. The bush grows between you and them. */
  spots: z.array(z.strictObject({ id, place: id, at: z.tuple([z.number(), z.number()]) })).min(2).max(3),
  scenes: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `overheard-<id>`. */
      id,
      place: id,
      lines: z.array(line).min(4).max(6),
      /** The line that does not mean what it says, counted from 0. */
      key: z.number().int().min(0),
      /** What the speaker of that line really means. */
      meaning: z.strictObject({ text, wrong }),
      /** A question about the people: usually who is annoyed, and with whom. */
      second: z.strictObject({ ask: bilingual, text, wrong }),
      /** How English does this. */
      lesson: bilingual,
      /** Said to the bush after a wrong answer to the first and to the second question. */
      caught: z.array(line).length(2),
    }),
  ),
});

export type Overheard = z.infer<typeof overheardSchema>;
export type OverheardScene = Overheard['scenes'][number];
export type OverheardLine = z.infer<typeof line>;
