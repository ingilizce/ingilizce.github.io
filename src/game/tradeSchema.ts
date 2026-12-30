/** Shape of src/content/scenes/trade.json. Like schema.ts, it runs in tests only; the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** Everything spoken sits under `say`, so that the voices find it. */
const spoken = z.strictObject({ say: bilingual });
/** By cast id. */
const byPerson = <T extends z.ZodType>(value: T) => z.record(id, value);

/** A real mistake or habit. `text`, because nobody should hear it in your voice. */
const mistake = z.strictObject({ text, trap: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word']), why: bilingual, reaction: spoken });
/** Your words. With a `phrase` alone, they are its text; with both, they contain it. */
const good = z.strictObject({ say: text.optional(), phrase: id.optional(), why: bilingual, reaction: spoken });

const personSchema = z.strictObject({
  id,
  /** What they demand. It never says why. */
  position: spoken,
  /** What is behind it, one question deep each. With two, the first is only the easy answer. */
  layers: z.array(z.strictObject({ good, note: bilingual, bad: z.tuple([mistake, mistake]) })).min(1).max(2),
  /** What it was really about. Shown at the end. */
  truth: bilingual,
});

/** One of your things, offered to one person. */
const offerSchema = z.strictObject({
  /** Conditional: it costs nothing until they say yes. */
  if: z.strictObject({ say: text }),
  /** Without a condition: they take it and still say no. */
  gift: z.strictObject({ say: text, reaction: spoken }),
  /** A mistake of the kind `id` in `slips`. */
  slip: z.strictObject({ id, text }),
  /** What they say while you don't know their reason. It must not give the reason away. Without it, `no` serves for both. */
  early: spoken.optional(),
  /** This is what they need. Exactly one of `yes` and `no`. */
  yes: spoken.extend({ why: bilingual }).optional(),
  no: spoken.optional(),
});

const closing = z.union([
  z.strictObject({ id, say: text, why: bilingual, reactions: byPerson(spoken) }),
  z.strictObject({ id, text, trap: z.enum(['grammar', 'too-blunt', 'too-weak', 'word-for-word']), why: bilingual, reactions: byPerson(spoken) }),
]);

const ending = z.strictObject({ headline: bilingual, story: bilingual });

export const tradeSchema = z.strictObject({
  /** Why an offer did not work, whatever it was. `early` must not tell whether it was the right thing. */
  whys: z.strictObject({ early: bilingual, no: bilingual, gift: bilingual }),
  slips: z.array(z.strictObject({ id, trap: z.enum(['grammar', 'too-blunt', 'word-for-word']), why: bilingual, reactions: byPerson(spoken) })),
  /** What they say when their patience is over. */
  enough: byPerson(spoken),
  /** The first of each list is the good one. The third way to close a deal gives one more thing away. */
  closings: z.strictObject({ deal: z.array(closing).length(3), none: z.array(closing).length(3) }),
  /** What you did with the reason of each person. */
  fates: z.strictObject({ agreed: bilingual, given: bilingual, left: bilingual, unasked: bilingual, unused: bilingual }),
  scenes: z.array(
    z.strictObject({
      /** Permanent: the diary refers to it as `trade-<id>`. */
      id,
      situation: id,
      title: bilingual,
      /** Under the title in "Places". */
      teaser: bilingual,
      brief: bilingual,
      goal: bilingual,
      people: z.tuple([personSchema, personSchema]),
      items: z.array(z.strictObject({ id, name: bilingual, offers: byPerson(offerSchema) })).min(3).max(4),
      /** They ask for one of your things and promise nothing for it. */
      push: z.strictObject({
        who: id,
        ask: spoken,
        takes: id,
        open: good,
        give: z.strictObject({ say: text, why: bilingual, reaction: spoken }),
        slam: mistake,
      }),
      /** The third one at the table, if you go round in circles. */
      interrupt: spoken.extend({ who: id }),
      endings: z.strictObject({ kept: ending, paid: ending, one: byPerson(ending), none: ending }),
    }),
  ),
});

export type TradeContent = z.infer<typeof tradeSchema>;
export type TradeScene = TradeContent['scenes'][number];
export type TradePerson = TradeScene['people'][number];
export type TradeItem = TradeScene['items'][number];
export type TradeEnding = keyof TradeScene['endings'];
export type TradeFate = keyof TradeContent['fates'];
