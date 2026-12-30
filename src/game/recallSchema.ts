/** Shape of recall.json and dream.json in src/content/scenes/. For tests; the site imports types only. */
import { z } from 'astro/zod';

const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
const said = z.strictObject({ say: bilingual });
const byEnding = z.strictObject({ great: bilingual, okay: bilingual, bad: bilingual });

export const recallSchema = z.strictObject({
  /** What they say when you do not remember and say nothing. Anybody may say it, after any line. */
  silence: z.array(said).min(3),
});

export const dreamSchema = z.strictObject({
  title: bilingual,
  brief: bilingual,
  goal: bilingual,
  /** What they say when you are not rude, whoever they are and whatever you said. */
  polite: z.array(said).min(6),
  headlines: byEnding,
  endings: byEnding,
  /** The phrases that can be dreamt of, each with its `too-blunt` trap word for word. Only where no other answer is rude too. */
  rude: z.array(z.strictObject({ phrase: z.string(), say: text })),
});

export type RecallContent = z.infer<typeof recallSchema>;
export type DreamContent = z.infer<typeof dreamSchema>;
