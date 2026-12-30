/** Shape of src/content/scenes/messages.json. Runs in tests only, like schema.ts: the site imports the types. */
import { z } from 'astro/zod';

const id = z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const text = z.string().trim().min(1);
const bilingual = z.strictObject({ en: text, tr: text });
/** What somebody says out loud. */
const spoken = z.strictObject({ say: bilingual });

/** Good English of yours, so it is said out loud too. `why` names what was kept, lost or added. */
const yours = z.strictObject({ say: text, why: bilingual, reaction: spoken });

const messageSchema = z.strictObject({
  /** Permanent: the diary refers to it as `message-<id>`. */
  id,
  /** Folk or cast id: whose message it is. A neighbour gives it to you on the walk, somebody at the table after a meeting. */
  from: id,
  /** Folk or cast id: who has to hear it. */
  to: id,
  /** The original, in the sender's own manner, with something in it that should stay between you two. In two breaths. */
  message: z.array(spoken).length(2),
  /** What the listener has to know in the end. */
  facts: z.array(bilingual).min(2).max(3),
  /** What the listener says when you come. Makes sense without knowing the message. */
  line: spoken,
  /** Every fact, in a tone for this listener. */
  whole: yours,
  /** Every fact, and the rudeness too. */
  raw: yours,
  /** Kind, but without these facts, as places in `facts`. A changed fact counts as lost. */
  soft: yours.extend({ loses: z.array(z.number().int().min(0)).min(1) }),
  /** Every fact, with a mistake of Turkish speakers or something of your own: somebody to blame, or a side you take. */
  slip: z.strictObject({ kind: z.enum(['mistake', 'blame', 'sides']), text, why: bilingual, reaction: spoken }),
  /** What the sender tells you later, by how it arrived. Must be funny without knowing the reaction, and at any time of day. */
  later: z.strictObject({ whole: spoken, raw: spoken, soft: spoken, slip: spoken }),
});

export const messagesSchema = z.strictObject({
  /** Everybody who can send something: how Turkish says "from them". */
  ablative: z.record(id, text),
  messages: z.array(messageSchema).length(8),
});

export type Messages = z.infer<typeof messagesSchema>;
export type Message = Messages['messages'][number];
