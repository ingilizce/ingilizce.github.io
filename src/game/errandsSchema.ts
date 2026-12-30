/** Shape of src/content/scenes/errands.json and gossip.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });

const errandSchema = z.strictObject({
  /** Permanent: the diary refers to it as `errand-<id>`. */
  id,
  /** Folk id: whose errand it is. */
  from: id,
  /** Folk or cast id: who gets it. */
  to: id,
  /** The phrase that answers `line` best. */
  phrase: id,
  item: bilingual,
  ask: spoken,
  /** What the listener says when you hand it over. Makes sense without knowing `ask`. */
  line: spoken,
  /** Their answer to the phrase. */
  reaction: spoken,
  /** Wrong answers for this line. Without them the traps of the phrase are used, which must then fit as they are. */
  wrong: z.array(z.strictObject({ text, why: bilingual, reaction: spoken })).min(2).max(3).optional(),
  /** What the neighbour says when you come back, by how it went. `wrong` must fit every wrong answer. */
  thanks: z.strictObject({ right: spoken, wrong: spoken }),
});

export const errandsSchema = z.strictObject({
  /** Everybody who can get something: how Turkish says "to them", and where they are. */
  people: z.record(id, z.strictObject({ dative: text, where: bilingual })),
  errands: z.array(errandSchema).min(12).max(15),
});

export const gossipSchema = z.array(
  z.strictObject({
    /** Permanent: the diary refers to it as `told-<id>`. */
    id,
    /** Folk id: who tells it. */
    who: id,
    when: z.strictObject({
      /** An event in `progress.diary`: a situation, `errand-<id>`, `errands`, `met-<folk id>`, `dream`, `story-launch`, `promise-<id>`, `floor-<id>`, `stroll-<id>`, `trade-<id>`. */
      event: id,
      /** How it ended last. Without it, any ending will do, also one we do not know. */
      how: z.array(id).min(1).optional(),
      /** Only from this many times on. Told once. */
      times: z.number().int().min(2).optional(),
    }),
    lines: z.array(spoken).min(1).max(2),
  }),
);

export type Errands = z.infer<typeof errandsSchema>;
export type Errand = Errands['errands'][number];
export type Gossip = z.infer<typeof gossipSchema>[number];
