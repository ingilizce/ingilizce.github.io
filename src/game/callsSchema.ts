/** Shape of src/content/scenes/calls.json. Like schema.ts it runs in tests only; the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });

export const callsSchema = z.strictObject({
  /** Where you stand to listen: x and z. The telephone hangs on the nearer post of the rope. */
  stand: z.tuple([z.number(), z.number()]),
  /** From easy to hard. */
  calls: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `call-<id>`. */
      id,
      /** A cast id. */
      who: id,
      /** The fast line, in a spelling the voices can read, and what it means. */
      say: bilingual,
      /** How the line is written on the screen, where the voices need another spelling. */
      shown: text.optional(),
      /** The same line with every word in full. */
      careful: z.strictObject({ say: text }),
      /** What fast speech does to it. `word` is one word of the line as it is shown, without spaces. */
      short: z.array(z.strictObject({ word: z.string().regex(/^\S+$/), full: text, how: bilingual })).min(1),
      /** What the caller means; the right answer first. The wrong ones come from hearing a short word wrongly. */
      answers: z.array(z.strictObject({ text, why: bilingual })).length(3),
    }),
  ),
});

export type Calls = z.infer<typeof callsSchema>;
export type Call = Calls['calls'][number];
