/** Turns a situation and saved progress into the rounds of one meeting. Pure: chance and time come from outside. */
import { matches } from './judge';
import { isDue } from './progress';
import type { Phrase, Situation } from './schema';
import type { Option, Progress, Round, Tile } from './types';

/** Rooms are mixed in later: see room.ts. So is the extra round: see extra.ts. */
type Kind = Exclude<Round['kind'], 'room' | 'ask' | 'tune'>;
type Random = () => number;

const MIN_ROUNDS = 10;
/** While new phrases remain, a meeting repeats at most this many due ones. */
const MAX_DUE = 2;
/** How many rounds later a missed phrase comes back. */
const RETURN_AFTER = 3;

const pick = <T>(items: T[], random: Random): T => items[Math.floor(random() * items.length)];

export function shuffle<T>(items: T[], random: Random): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** The best known phrases are typed until this many rounds are; the others are answered by choosing. About half of a meeting. */
const MAX_TYPED = 5;

/** The better a phrase is known, the fewer easy rounds it gets. Typing comes first: a reply round shows the phrase. */
function kindsFor(phrase: Phrase, progress: Progress, typed: number): Kind[] {
  const box = progress.phrases[phrase.id]?.box ?? 0;
  if (box >= 5) return [typed < MAX_TYPED ? 'recall' : 'reply'];
  if (box >= 3) return ['recall', 'reply'];
  return ['decode', 'build', 'reply'];
}

/** A few missed or due phrases, then new ones in file order, then the other due ones, then the least practised. */
function rankPhrases(phrases: Phrase[], progress: Progress, now: number): Phrase[] {
  const seen = (p: Phrase) => progress.phrases[p.id];
  const missRate = (p: Phrase) => seen(p).missed / Math.max(1, seen(p).seen);
  const known = phrases
    .filter(seen)
    .sort((a, b) => seen(a).box - seen(b).box || missRate(b) - missRate(a) || seen(a).lastSeen - seen(b).lastSeen);
  const due = known.filter((p) => isDue(seen(p), now));
  return [
    ...due.slice(0, MAX_DUE),
    ...phrases.filter((p) => !seen(p)),
    ...due.slice(MAX_DUE),
    // Fewest rounds first, so playing again soon brings other phrases.
    ...known.filter((p) => !isDue(seen(p), now)).sort((a, b) => seen(a).seen - seen(b).seen),
  ];
}

/**
 * Mixes the phrases so that none comes twice in a row, keeping each one's kinds in order.
 * Where it can, it also avoids three rounds of one kind in a row.
 */
function interleave(queues: { phrase: Phrase; kinds: Kind[] }[], random: Random) {
  const order: { phrase: Phrase; kind: Kind }[] = [];
  let left = queues.reduce((sum, q) => sum + q.kinds.length, 0);
  for (; left > 0; left--) {
    const open = queues.filter((q) => q.kinds.length > 0);
    // A phrase holding more than half of what is left must go now, or it would end up next to itself.
    const urgent = open.find((q) => q.kinds.length * 2 > left);
    const [previous, last] = [order.at(-2), order.at(-1)];
    const others = open.filter((q) => q.phrase !== last?.phrase);
    const fresh = others.filter((q) => previous?.kind !== last?.kind || q.kinds[0] !== last?.kind);
    const queue = urgent ?? pick(fresh.length > 0 ? fresh : others, random);
    order.push({ phrase: queue.phrase, kind: queue.kinds.shift()! });
  }
  return order;
}

function makeTiles(phrase: Phrase, roundId: string, random: Random): Tile[] {
  const pieces = [
    ...phrase.chunks.map((text) => ({ text, belongs: true })),
    ...phrase.decoys.map((text) => ({ text, belongs: false })),
  ];
  const tiles = shuffle(pieces, random);
  const isSolved = () =>
    matches(tiles.filter((t) => t.belongs).map((t) => t.text).join(' '), phrase.text);
  while (isSolved()) tiles.push(tiles.shift()!);
  return tiles.map(({ text }, i) => ({ id: `${roundId}-${i}`, text }));
}

/** An unused line if there is one, from the person who has talked to you least. */
export function pickCue(phrase: Phrase, before: Round[], random: Random) {
  const used = new Set(before.map((r) => r.line.en));
  const unused = phrase.cues.filter((c) => !used.has(c.line.en));
  const talks = (speaker: string) => before.filter((r) => r.kind !== 'decode' && r.speaker === speaker).length;
  return shuffle(unused.length > 0 ? unused : phrase.cues, random).sort(
    (a, b) => talks(a.speaker) - talks(b.speaker),
  )[0];
}

function makeRound(
  kind: Kind,
  phrase: Phrase,
  situation: Situation,
  before: Round[],
  random: Random,
  isReturn = false,
): Round {
  const id = `${phrase.id}-${kind}${isReturn ? '-return' : ''}`;
  const withIds = (options: Omit<Option, 'id'>[]): Option[] =>
    shuffle(options, random).map((option, i) => ({ id: `${id}-${i}`, ...option }));

  if (kind === 'decode') {
    const others = situation.cast.filter((c) => c.id !== before.at(-1)?.speaker);
    return {
      id,
      kind,
      phraseId: phrase.id,
      speaker: pick(others, random).id,
      line: { en: phrase.text, tr: phrase.tr },
      isReturn,
      options: withIds([
        { text: phrase.meaning.text, correct: true, trap: null, why: phrase.use, reaction: null },
        ...phrase.meaning.wrong.map((w) => ({ ...w, correct: false, trap: null, reaction: null })),
      ]),
    };
  }

  const cue = pickCue(phrase, before, random);
  const base = { id, phraseId: phrase.id, speaker: cue.speaker, line: cue.line, isReturn };
  if (kind === 'build') {
    return {
      ...base,
      kind,
      intent: { en: phrase.meaning.text, tr: phrase.tr },
      tiles: makeTiles(phrase, id, random),
      reaction: cue.reaction,
    };
  }
  if (kind === 'recall') {
    return { ...base, kind, intent: { en: phrase.meaning.text, tr: phrase.tr }, reaction: cue.reaction };
  }
  return {
    ...base,
    kind,
    options: withIds([
      { text: phrase.text, correct: true, trap: null, why: phrase.use, reaction: cue.reaction },
      ...phrase.traps.map((t) => ({ text: t.text, correct: false, trap: t.kind, why: t.why, reaction: t.reaction })),
    ]),
  };
}

export function planMeeting(situation: Situation, progress: Progress, now: number, random: Random): Round[] {
  const queues: { phrase: Phrase; kinds: Kind[] }[] = [];
  let count = 0;
  for (const phrase of rankPhrases(situation.phrases, progress, now)) {
    if (count >= MIN_ROUNDS) break;
    const kinds = kindsFor(phrase, progress, queues.filter((q) => q.kinds.includes('recall')).length);
    queues.push({ phrase, kinds });
    count += kinds.length;
  }
  const rounds: Round[] = [];
  for (const { phrase, kind } of interleave(queues, random)) {
    rounds.push(makeRound(kind, phrase, situation, rounds, random));
  }
  return rounds;
}

/**
 * After a miss in rounds[index], brings the phrase back once as another kind.
 * If it was coming again anyway, that round becomes the return, so meetings stay short.
 */
export function scheduleReturn(rounds: Round[], index: number, situation: Situation, random: Random): Round[] {
  const { phraseId, kind } = rounds[index];
  const phrase = situation.phrases.find((p) => p.id === phraseId);
  if (!phrase || rounds.some((r) => r.phraseId === phraseId && r.isReturn)) return rounds;

  // A room practises the phrase only if that is the version that fits.
  const isPractice = (r: Round) => r.kind !== 'room' || r.options.some((o) => o.correct && o.text === phrase.text);
  const planned = rounds.findIndex((r, i) => i > index && r.phraseId === phraseId && isPractice(r));
  if (planned > 0) return rounds.with(planned, { ...rounds[planned], isReturn: true });

  const extra = makeRound(kind === 'build' ? 'reply' : 'build', phrase, situation, rounds, random, true);
  let at = index + RETURN_AFTER;
  // Not right before or after a room with the same phrase.
  while (at <= rounds.length && [rounds[at - 1], rounds[at]].some((r) => r?.phraseId === phraseId && r.kind === 'room')) at++;
  return rounds.toSpliced(at, 0, extra);
}
