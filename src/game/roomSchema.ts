/** Shape of src/content/scenes/read-the-room.json and repair.json. Runs in tests only, like schema.ts. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** A line somebody else says. Your own lines are plain English. */
const line = z.strictObject({ say: bilingual });
const tone = z.enum(['soft', 'neutral', 'firm']);

/** One way to say it. All three are correct English; each lands differently on this listener. */
const version = z.strictObject({ say: text, reaction: line, why: bilingual });

export const roomSchema = z.strictObject({
  /** How each person at the table likes to be spoken to, and the tone that usually follows from it. */
  people: z.array(z.strictObject({ id, tone, how: bilingual })).length(3),
  /** What can matter more than habit. */
  stakes: bilingual,
  sets: z.array(
    z.strictObject({
      id,
      situation: id,
      /** The phrase that is one of the versions. */
      phraseId: id,
      listener: id,
      best: tone,
      /** True when the moment decides, not the listener's habit. */
      stakes: z.boolean(),
      line,
      intent: bilingual,
      versions: z.strictObject({ soft: version, neutral: version, firm: version }),
    }),
  ),
});

/** `restates`: the phrase you needed follows at once. */
const attempt = z.strictObject({ say: text, restates: z.boolean(), reaction: line, why: bilingual });

export const repairSchema = z.strictObject({
  sets: z.array(
    z.strictObject({
      id,
      /** What went wrong with your answer. */
      slip: z.enum(['blunt', 'weak', 'unclear', 'beside']),
      /** Reactions by cast id. */
      good: attempt.omit({ reaction: true }).extend({ restates: z.literal(true), reactions: z.record(id, line) }),
      /** Apologises far too much. */
      sorry: attempt,
      /** Explains, justifies or doubles down. */
      defend: attempt,
    }),
  ),
});

export type Tone = z.infer<typeof tone>;
export type RoomContent = z.infer<typeof roomSchema>;
export type RoomSet = RoomContent['sets'][number];
export type RepairSet = z.infer<typeof repairSchema>['sets'][number];
export type Slip = RepairSet['slip'];
