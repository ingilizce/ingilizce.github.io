/**
 * Shape of the static content in src/content/. The schema runs in tests only;
 * the site imports the types, so zod never reaches the visitor.
 */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
/** English shown first, Turkish one tap away. */
const bilingual = z.strictObject({ en: text, tr: text });

export const castMemberSchema = z.strictObject({
  id,
  name: text,
  role: bilingual,
  seat: z.enum(['left', 'middle', 'right']),
});

/** A wrong answer someone would really give, and why it fails. */
const trapSchema = z.strictObject({
  text,
  kind: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word', 'off-topic']),
  why: bilingual,
  /** What the other person says back when you use it. */
  reaction: bilingual,
});

export const phraseSchema = z.strictObject({
  /** Permanent: saved progress refers to it. Never rename or reuse. */
  id,
  text,
  tr: text,
  tone: z.enum(['soft', 'neutral', 'firm']),
  /** When and with whom to use it. */
  use: bilingual,
  /** The phrase cut into movable pieces. Joined with spaces they equal `text`. */
  chunks: z.array(text).min(3).max(7),
  /** Extra pieces that do not belong, usually a typical Turkish-speaker mistake. */
  decoys: z.array(text).min(1).max(2),
  /** What the speaker really means, in plain English. */
  meaning: z.strictObject({
    text,
    wrong: z.array(z.strictObject({ text, why: bilingual })).length(2),
  }),
  /** Lines this phrase is a good reply to. Each must make sense in any order; three let a missed phrase return with a new line. */
  cues: z.array(z.strictObject({ speaker: id, line: bilingual, reaction: bilingual })).min(3),
  traps: z.array(trapSchema).min(2).max(3),
});

export const situationSchema = z.strictObject({
  id,
  title: bilingual,
  /** Where you are and what is at stake. */
  brief: bilingual,
  goal: bilingual,
  cast: z.array(castMemberSchema).length(3),
  phrases: z.array(phraseSchema).min(12),
  endings: z.strictObject({ great: bilingual, okay: bilingual, bad: bilingual }),
});

export const roadmapSchema = z.strictObject({
  tracks: z.array(
    z.strictObject({
      id,
      title: bilingual,
      stops: z.array(
        z.strictObject({
          id,
          title: bilingual,
          /** Situation file name, or null while it is not written yet. */
          situation: id.nullable(),
        }),
      ),
    }),
  ),
});

export type CastMember = z.infer<typeof castMemberSchema>;
export type Phrase = z.infer<typeof phraseSchema>;
export type Situation = z.infer<typeof situationSchema>;
export type Roadmap = z.infer<typeof roadmapSchema>;
export type Bilingual = z.infer<typeof bilingual>;
export type TrapKind = z.infer<typeof trapSchema>['kind'];
