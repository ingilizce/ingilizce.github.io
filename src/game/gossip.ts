/** What a neighbour says to you: thanks, news about you, or the usual hello. Pure: it only reads the diary. */
import gossipJson from '../content/scenes/gossip.json';
import { folk } from './content';
import { errandEvent, errands } from './errands';
import type { Gossip } from './errandsSchema';
import { heardEvent, reportFrom } from './messages';
import type { Bilingual } from './schema';
import type { Memory, Progress } from './types';

export const gossip = gossipJson as Gossip[];

export const metEvent = (who: string) => `met-${who}`;
const thanksEvent = (errand: string) => `thanks-${errand}`;
const toldEvent = (piece: string) => `told-${piece}`;
/** Nobody tells the same thing a third time. */
const ENOUGH = 2;

export type Talk = {
  kind: 'hello' | 'thanks' | 'news';
  lines: Bilingual[];
  /** What to write into the diary, so that it is not said again. */
  event: string | null;
};

/** After the first time, only when it has happened anew. */
const isNew = (happened: Memory, told: Memory | undefined) => !told || told.at < happened.at;

function thanksFrom(who: string, { diary }: Progress): Talk | null {
  const [last] = errands.filter(({ id, from }) => from === who && diary[errandEvent(id)]).sort((a, b) => diary[errandEvent(b.id)].at - diary[errandEvent(a.id)].at);
  if (!last || !isNew(diary[errandEvent(last.id)], diary[thanksEvent(last.id)])) return null;
  const how = diary[errandEvent(last.id)].last === 'right' ? 'right' : 'wrong';
  return { kind: 'thanks', lines: [last.thanks[how].say], event: thanksEvent(last.id) };
}

/** What came of a message you passed on for them. */
function outcomeFrom(who: string, progress: Progress): Talk | null {
  const report = reportFrom(progress, [who]);
  return report && { kind: 'thanks', lines: [report.message.later[report.how].say], event: heardEvent(report.message.id) };
}

/** The newest first. How often something happened is no news, so it comes last and is told once. */
function newsFrom(who: string, { diary }: Progress): Talk | null {
  const fits = ({ id, when: { event, how, times } }: Gossip) => {
    const happened = diary[event];
    const told = diary[toldEvent(id)];
    if (!happened || (how && !how.includes(happened.last))) return false;
    return times ? !told && happened.times >= times : isNew(happened, told) && (told?.times ?? 0) < ENOUGH;
  };
  const age = ({ when }: Gossip) => (when.times ? 0 : diary[when.event].at);
  const [piece] = gossip.filter((one) => one.who === who && fits(one)).sort((a, b) => age(b) - age(a));
  return piece ? { kind: 'news', lines: piece.lines.map((line) => line.say), event: toldEvent(piece.id) } : null;
}

/** The first time they introduce themselves; later they come to the point. */
export function talkWith(who: string, progress: Progress): Talk {
  const hello: Talk = { kind: 'hello', lines: folk.find(({ id }) => id === who)!.lines, event: null };
  if (!progress.diary[metEvent(who)]) return hello;
  return thanksFrom(who, progress) ?? outcomeFrom(who, progress) ?? newsFrom(who, progress) ?? hello;
}
