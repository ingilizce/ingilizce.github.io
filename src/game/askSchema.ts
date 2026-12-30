/** Shape of src/content/scenes/ask-first.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });

/** `note` is the fact you learn, `why` says what makes the question a good one. */
const useful = z.strictObject({ say: text, reaction: spoken, note: bilingual, why: bilingual });
/** All of them are good English and sound equally possible: only the facts decide. */
const commitment = z.strictObject({ say: text, reaction: spoken, why: bilingual });

export const askSchema = z.strictObject({
  scenes: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `ask-<id>`. */
      id,
      situation: id,
      speaker: id,
      /** Vague on purpose. */
      line: spoken,
      aim: bilingual,
      useful: z.tuple([useful, useful]),
      /** A real mistake or too blunt. `text`, because nobody should hear it in your voice. */
      trap: z.strictObject({ text, reaction: spoken, note: bilingual }),
      /** Polite, and no help at all. */
      idle: z.strictObject({ say: text, reaction: spoken, note: bilingual }),
      /** Fits both facts. */
      best: commitment,
      /** Each fails because of one fact: the first of the first useful question, the second of the second. */
      poor: z.tuple([commitment, commitment]),
    }),
  ),
});

export type AskScene = z.infer<typeof askSchema>['scenes'][number];
