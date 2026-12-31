/**
 * Shape of the static content in src/content/. The schema runs in tests only;
 * the site imports the types, so zod never reaches the visitor.
 */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
/** English shown first, Turkish one tap away. */
const bilingual = z.strictObject({ en: text, tr: text });

/** Everyone here is an animal; each has a model in public/models/. */
const animal = z.enum(['rabbit', 'fox', 'bear', 'squirrel', 'badger', 'frog', 'hedgehog']);

/** The voices we use from Kitten TTS 2 Nano. A new one also needs a run of assets/voice/build_voice.py. */
const voice = z.enum(['eleanor', 'martha', 'serena', 'iris', 'grace', 'edith', 'otis', 'vincent', 'max', 'danny']);

export const castMemberSchema = z.strictObject({
  id,
  name: text,
  animal,
  voice,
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

/** Animals who only say hello. Their places are in src/scenes/forest.json, by animal. */
export const folkSchema = z.array(
  z.strictObject({ id, animal, voice, name: text, role: bilingual, lines: z.array(bilingual).min(1).max(3) }),
);

/** Words and phrases found on leaves in the forest, and what the neighbours say to make you use them. */
export const keywordsSchema = z.array(
  z.strictObject({
    /** Permanent, like a phrase id. */
    id,
    text,
    kind: z.enum(['business', 'phrasal', 'link', 'word', 'idiom', 'concept']),
    /** Roughly how advanced it is (CEFR). */
    level: z.enum(['B1', 'B2', 'C1', 'C2']),
    tr: text,
    meaning: bilingual,
    /** Spoken when you find the leaf. */
    example: text,
    /** The keyword as it stands in the example, in the pieces you put back after finding it: words, or parts of one word with · between them. */
    build: text.regex(/^[^ ·]+(?:(?: [^ ·]+)+|(?:·[^ ·]+)+)$/),
    /** Pieces that fit nowhere in it. */
    decoys: z.array(text).min(1).max(2),
    uses: z.array(
      z.strictObject({
        /** Folk id. */
        who: id,
        line: bilingual,
        /** Your answer, with ___ where the keyword goes. */
        reply: text.regex(/^[^_]+___[^_]+$/),
        reaction: bilingual,
        /** Two other keywords that clearly do not fit here. */
        rivals: z.array(id).length(2),
      }),
    ),
  }),
);

/** Where leaves grow. There are more places than leaves, so a new one can grow somewhere else. */
export const leafPlacesSchema = z.array(
  z.strictObject({
    /** x and z in the forest. */
    at: z.tuple([z.number(), z.number()]),
    /** A hint for those who look for the leaf. */
    where: bilingual,
  }),
);

export type Animal = z.infer<typeof animal>;
export type Folk = z.infer<typeof folkSchema>;
export type Keyword = z.infer<typeof keywordsSchema>[number];
export type LeafPlace = z.infer<typeof leafPlacesSchema>[number];
export type CastMember = z.infer<typeof castMemberSchema>;
export type Phrase = z.infer<typeof phraseSchema>;
export type Situation = z.infer<typeof situationSchema>;
export type Roadmap = z.infer<typeof roadmapSchema>;
export type Bilingual = z.infer<typeof bilingual>;
export type TrapKind = z.infer<typeof trapSchema>['kind'];
