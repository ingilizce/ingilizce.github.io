/**
 * Hidden interests: two colleagues say no, and neither says why. Ask what is behind it, then offer what helps, with an "if".
 * Pure: chance comes from outside. Every choice goes through `tradeOptions`; some only turn to somebody, the others are said out loud.
 */
import content from '../content/scenes/trade.json';
import { findSituation } from './content';
import { findFloor, floorEvent } from './floor';
import type { Bilingual, TrapKind } from './schema';
import { shuffle } from './session';
import type { TradeContent, TradeEnding, TradeFate, TradeItem, TradePerson, TradeScene } from './tradeSchema';
import type { Ending, Feedback, Mood, Progress, Trade, TradeOutcome } from './types';

type Random = () => number;
type Moods = Record<string, Mood>;
type Heard = Trade['heard'];

const { whys, slips, enough, closings, fates, scenes } = content as unknown as TradeContent;

/** The negotiation that is played with this situation, if there is one. */
export const findTrade = (situationId: string | undefined): TradeScene | null => scenes.find((one) => one.situation === situationId) ?? null;
/** What the diary calls it. */
export const tradeEvent = ({ id }: Pick<TradeScene, 'id'>) => `trade-${id}`;

/** After so many turns one of them asks for something. */
export const PUSH_AT = 2;
/** From here on you may stop, even without a deal. */
export const CLOSE_FROM = 4;
/** Nobody listens to more than this. Whoever wastes no words never gets there. */
export const MAX_TURNS = 9;
/** At this mood they stop negotiating. */
const ENOUGH: Mood = -2;

export const BACK = 'back';

const sceneOf = (trade: Trade): TradeScene => scenes.find((one) => one.id === trade.scene)!;
const personIn = (scene: TradeScene, id: string): TradePerson => scene.people.find((one) => one.id === id)!;
const phraseText = (scene: TradeScene, id: string) => findSituation(scene.situation)!.phrases.find((p) => p.id === id)!.text;
const wordsOf = (scene: TradeScene, one: { say?: string; phrase?: string }) => one.say ?? phraseText(scene, one.phrase!);
const slipOf = (id: string) => slips.find((one) => one.id === id)!;

/** Those you can still win. */
export const openPeople = (trade: Trade) => sceneOf(trade).people.filter(({ id }) => !trade.agreed.includes(id) && !trade.left.includes(id));
/** What you can still offer. */
export const itemsLeft = (trade: Trade): TradeItem[] => sceneOf(trade).items.filter(({ id }) => !trade.gone.some((one) => one.item === id));
const knowsAll = (trade: Trade, person: TradePerson) => trade.known[person.id] === person.layers.length;

const pairOf = (item: string, who: string) => `${item}-${who}`;
/** Not again what somebody has refused although you knew their reason. */
const offersFor = (trade: Trade, who: string) => itemsLeft(trade).filter(({ id }) => !trade.tried.includes(pairOf(id, who)));

type Wording = {
  id: string;
  text: string;
  outcome: TradeOutcome;
  trap: TrapKind | null;
  /** By how much it warms or cools them. */
  step: 1 | 0 | -1;
  /** What their face shows. They also smile when you give too much. */
  isPleased: boolean;
  why: Bilingual;
  reaction: Bilingual;
  phrase?: string;
};
const mistake = (id: string, one: { text: string; trap: TrapKind; why: Bilingual }, reaction: Bilingual): Wording => ({
  id, text: one.text, outcome: 'mistake', trap: one.trap, step: -1, isPleased: false, why: one.why, reaction,
});

const layerNow = (trade: Trade, who: string) => personIn(sceneOf(trade), who).layers[trade.known[who]];

function questions(trade: Trade, who: string): Wording[] {
  const scene = sceneOf(trade);
  const { layers } = personIn(scene, who);
  const { good, bad } = layerNow(trade, who);
  return [
    {
      id: 'good', text: wordsOf(scene, good), outcome: trade.known[who] + 1 < layers.length ? 'hinted' : 'opened', trap: null,
      step: 1, isPleased: true, why: good.why, reaction: good.reaction.say, phrase: good.phrase,
    },
    ...bad.map((one, i) => mistake(`bad-${trade.known[who]}-${i}`, one, one.reaction.say)),
  ];
}

function offerWords(trade: Trade, who: string, item: TradeItem): Wording[] {
  const { if: linked, gift, slip, early, yes, no } = item.offers[who];
  const kind = slipOf(slip.id);
  const isKnown = knowsAll(trade, personIn(sceneOf(trade), who));
  const answer: Pick<Wording, 'outcome' | 'step' | 'isPleased' | 'why' | 'reaction'> =
    yes && isKnown
      ? { outcome: 'yes', step: 1, isPleased: true, why: yes.why, reaction: yes.say }
      : { outcome: isKnown ? 'no' : 'early', step: -1, isPleased: false, why: isKnown ? whys.no : whys.early, reaction: ((!isKnown && early) || no)!.say };
  return [
    { id: 'if', text: linked.say, trap: null, ...answer },
    { id: 'gift', text: gift.say, outcome: 'gift', trap: null, step: 0, isPleased: true, why: whys.gift, reaction: gift.reaction.say },
    mistake(`slip-${pairOf(item.id, who)}`, { ...kind, text: slip.text }, kind.reactions[who].say),
  ];
}

function refusals(scene: TradeScene): Wording[] {
  const { open, give, slam } = scene.push;
  return [
    { id: 'open', text: wordsOf(scene, open), outcome: 'refused', trap: null, step: 0, isPleased: true, why: open.why, reaction: open.reaction.say, phrase: open.phrase },
    { id: 'give', text: give.say, outcome: 'gave-in', trap: null, step: 0, isPleased: true, why: give.why, reaction: give.reaction.say },
    mistake('slam', slam, slam.reaction.say),
  ];
}

/** Whoever says the last word: the one who agreed last, or somebody who is still at the table. */
const closerOf = (trade: Trade) => trade.agreed.at(-1) ?? (openPeople(trade).find(({ id }) => id === trade.who) ?? openPeople(trade)[0]).id;
function goodbyes(trade: Trade, who: string): Wording[] {
  const isDeal = trade.agreed.length > 0;
  return closings[isDeal ? 'deal' : 'none'].flatMap((one, i): Wording[] => {
    const reaction = one.reactions[who].say;
    if ('trap' in one) {
      const isRude = one.trap === 'too-blunt';
      return [{ ...mistake(one.id, one, reaction), step: isRude ? -1 : 0, isPleased: !isRude }];
    }
    // The third way to close a deal needs something to give.
    if (isDeal && i > 0 && itemsLeft(trade).length === 0) return [];
    return [{ id: one.id, text: one.say, outcome: i > 0 ? 'overpaid' : isDeal ? 'closed' : 'parted', trap: null, step: 0, isPleased: true, why: one.why, reaction }];
  });
}

/** Everything you could say at a step where words are chosen, the good one first. What has failed is not offered again. */
function wordings(trade: Trade): Wording[] {
  const { step, who, item, tried } = trade;
  const all =
    step === 'ask' ? questions(trade, who!)
    : step === 'word' ? offerWords(trade, who!, sceneOf(trade).items.find(({ id }) => id === item)!)
    : step === 'push' ? refusals(sceneOf(trade))
    : step === 'close' ? goodbyes(trade, who!)
    : [];
  return all.filter(({ id }) => !(step === 'ask' ? tried.includes(`${who}-${id}`) : tried.includes(id)));
}

/** At these steps you only decide whom you turn to and what about. Nothing is said yet. */
const isSilent = ({ step }: Trade) => step === 'hear' || step === 'choose' || step === 'offer';
/** You came here by yourself, so you can also go back. */
const canGoBack = (trade: Trade) => trade.step === 'ask' || trade.step === 'offer' || trade.step === 'word' || (trade.step === 'close' && !mustClose(trade));
const mustClose = (trade: Trade) => trade.turns >= MAX_TURNS || openPeople(trade).length === 0;

const moves = (trade: Trade) =>
  openPeople(trade).flatMap((person) => [
    ...(knowsAll(trade, person) ? [] : [`ask-${person.id}`]),
    ...(offersFor(trade, person.id).length > 0 ? [`offer-${person.id}`] : []),
  ]);

/** What can be chosen now, in the order it is shown. `text` is there where these are your words. */
export function tradeOptions(trade: Trade): { id: string; text?: string }[] {
  const { step, options, turns } = trade;
  const back = canGoBack(trade) ? [{ id: BACK }] : [];
  if (step === 'hear') return [{ id: 'other' }];
  if (step === 'choose') {
    const all = moves(trade);
    return [...all, ...(turns >= CLOSE_FROM || all.length === 0 ? ['close'] : [])].map((id) => ({ id }));
  }
  if (step === 'offer') return [...offersFor(trade, trade.who!).map(({ id }) => ({ id })), ...back];
  const words = wordings(trade);
  return [...options.map((id) => ({ id, text: words.find((one) => one.id === id)!.text })), ...back];
}

export function beginTrade(scene: TradeScene): Trade {
  const [first] = scene.people;
  return {
    scene: scene.id, beat: 0, step: 'hear', who: null, item: null, options: [], heard: { speaker: first.id, line: first.position.say },
    turns: 0, known: Object.fromEntries(scene.people.map(({ id }) => [id, 0])), tried: [], agreed: [], left: [], gone: [], outcome: null, used: [], ending: null,
  };
}

const withWords = (trade: Trade, random: Random): Trade => ({ ...trade, options: shuffle(wordings(trade).map(({ id }) => id), random) });

/** Turns to somebody, takes up a thing, or goes back. Null if this choice is said out loud: then it is one for `sayTrade`. */
export function turnTrade(trade: Trade, id: string, random: Random): Trade | null {
  if (id === BACK) return trade.step === 'word' ? { ...trade, step: 'offer', item: null, options: [] } : { ...trade, step: 'choose', who: null, options: [] };
  if (!isSilent(trade)) return null;
  if (trade.step === 'hear') {
    const [, second] = sceneOf(trade).people;
    return { ...trade, beat: trade.beat + 1, step: 'choose', heard: { speaker: second.id, line: second.position.say } };
  }
  if (trade.step === 'offer') return withWords({ ...trade, step: 'word', item: id }, random);
  if (id === 'close') return withWords({ ...trade, step: 'close', who: closerOf(trade) }, random);
  const [, step, who] = id.match(/^(ask|offer)-(.+)$/)!;
  return step === 'ask' ? withWords({ ...trade, step, who }, random) : { ...trade, step: 'offer', who };
}

type Answered = {
  trade: Trade;
  moods: Moods;
  /** `correct` is what their faces show. */
  feedback: Feedback;
  /** What is heard in your voice. Null after a mistake: then only they are heard. */
  said: string | null;
  /** The phrase this says something about, and whether you knew it. */
  proof: { phrase: string; isKnown: boolean } | null;
};

const clamp = (mood: number) => Math.max(-2, Math.min(2, mood)) as Mood;

/** Everything that follows from saying something. */
export function sayTrade(trade: Trade, moods: Moods, id: string): Answered {
  const { step, item } = trade;
  const who = trade.who!;
  const words = wordings(trade);
  const chosen = words.find((one) => one.id === id)!;
  const { outcome, trap, text, why, isPleased, phrase } = chosen;
  const mood = clamp(moods[who] + chosen.step);
  // Saying goodbye rudely ends nothing that was not over.
  const hasLeft = step !== 'close' && chosen.step < 0 && mood <= ENOUGH;
  const reaction = { speaker: who, line: hasLeft ? enough[who].say : chosen.reaction };
  const [asked] = words.filter((one) => one.phrase);
  // While you may still find the right words, nobody tells you.
  const isOver = step === 'push' || step === 'close';
  const thing = outcome === 'yes' || outcome === 'gift' ? item : outcome === 'gave-in' ? sceneOf(trade).push.takes : outcome === 'overpaid' ? itemsLeft(trade)[0].id : null;
  const failed = outcome === 'mistake' ? [step === 'ask' ? `${who}-${id}` : id] : outcome === 'no' ? [pairOf(item!, who)] : [];
  return {
    trade: {
      ...trade,
      turns: trade.turns + 1,
      heard: reaction,
      known: step === 'ask' && !trap ? { ...trade.known, [who]: trade.known[who] + 1 } : trade.known,
      tried: [...trade.tried, ...failed],
      agreed: outcome === 'yes' ? [...trade.agreed, who] : trade.agreed,
      left: hasLeft ? [...trade.left, who] : trade.left,
      gone: thing ? [...trade.gone, { item: thing, to: who, how: outcome === 'yes' ? 'deal' : 'gift' }] : trade.gone,
      outcome: { kind: outcome, trap, needed: isOver && chosen !== words[0] ? words[0].text : null },
      used: phrase ? [...trade.used, phrase] : trade.used,
    },
    moods: { ...moods, [who]: mood },
    feedback: { correct: isPleased, answer: text, phraseId: phrase ?? asked?.phrase ?? null, why, reaction },
    said: trap ? null : text,
    // Giving in is good English too, so it says nothing about the phrase.
    proof: phrase ? { phrase, isKnown: true } : trap && asked ? { phrase: asked.phrase!, isKnown: false } : null,
  };
}

/** After an answer: a demand of theirs, your next turn, the goodbye, or the end. */
export function goOnTrade(before: Trade, random: Random): Trade {
  const scene = sceneOf(before);
  const { push, interrupt } = scene;
  const open = openPeople(before);
  const isOver = before.step === 'close' || (open.length === 0 && before.agreed.length === 0);
  if (isOver) return { ...before, ending: endingOf(before) };
  const trade: Trade = { ...before, beat: before.beat + 1, step: 'choose', who: null, item: null, options: [] };
  if (trade.turns === PUSH_AT && open.some(({ id }) => id === push.who) && itemsLeft(trade).some(({ id }) => id === push.takes)) {
    return withWords({ ...trade, step: 'push', who: push.who, heard: { speaker: push.who, line: push.ask.say } }, random);
  }
  if (!mustClose(trade)) return trade;
  const heard: Heard = open.length === 0 ? trade.heard : { speaker: interrupt.who, line: interrupt.say };
  return withWords({ ...trade, step: 'close', who: closerOf(trade), heard }, random);
}

export function endingOf(trade: Trade): TradeEnding {
  if (trade.agreed.length < 2) return trade.agreed.length === 0 ? 'none' : 'one';
  return itemsLeft(trade).length > 0 ? 'kept' : 'paid';
}
export const TRADE_MOOD: Record<TradeEnding, Ending> = { kept: 'great', paid: 'okay', one: 'okay', none: 'bad' };

/** How it ended, in words. */
export function tradeStory(trade: Trade): { headline: Bilingual; story: Bilingual } {
  const { endings } = sceneOf(trade);
  const ending = endingOf(trade);
  return ending === 'one' ? endings.one[trade.agreed[0]] : endings[ending];
}
/** The headline an ending left behind in the diary. Which of the two agreed is forgotten, so half a deal has one for both. */
const HALF: Bilingual = { en: 'One yes, one no.', tr: 'Bir evet, bir hayır.' };
export const lastHeadline = (scene: TradeScene, last: string | undefined): Bilingual | null =>
  last === 'one' ? HALF : last === 'kept' || last === 'paid' || last === 'none' ? scene.endings[last].headline : null;

function fateOf(trade: Trade, person: TradePerson): TradeFate {
  if (trade.agreed.includes(person.id)) return 'agreed';
  if (!knowsAll(trade, person)) return 'unasked';
  if (trade.gone.some(({ item }) => sceneOf(trade).items.find(({ id }) => id === item)!.offers[person.id].yes)) return 'given';
  return trade.left.includes(person.id) ? 'left' : 'unused';
}
/** What each of them really wanted, what you made of it, and the questions that show it. */
export const truthsOf = (trade: Trade) => {
  const scene = sceneOf(trade);
  return scene.people.map((person) => ({
    who: person.id,
    truth: person.truth,
    fate: fates[fateOf(trade, person)],
    isAgreed: trade.agreed.includes(person.id),
    questions: person.layers.map(({ good }, i) => ({ text: wordsOf(scene, good), isAsked: trade.known[person.id] > i })),
  }));
};

/** What you know so far, always in sight: their words, what is behind them, and what you still have. */
export function notesOf(trade: Trade) {
  const { people, items } = sceneOf(trade);
  return {
    // Nothing is noted down before it was said.
    people: people.slice(0, trade.step === 'hear' ? 1 : 2).map(({ id, position, layers }) => ({
      who: id,
      position: position.say,
      learned: layers.slice(0, trade.known[id]).map(({ note }) => note),
      state: trade.agreed.includes(id) ? ('agreed' as const) : trade.left.includes(id) ? ('left' as const) : null,
    })),
    items: items.map(({ id, name }) => ({ id, name, gone: trade.gone.find((one) => one.item === id) ?? null })),
  };
}
/** Things you gave without getting anything for them. */
export const giftsOf = (trade: Trade) => notesOf(trade).items.filter(({ gone }) => gone?.how === 'gift');

/** The slot in "Places" shows this or "Take the floor": the floor first, then whichever was played longer ago. */
export function isTradeNext(situationId: string, { diary }: Pick<Progress, 'diary'>): boolean {
  const [trade, floor] = [findTrade(situationId), findFloor(situationId)];
  if (!trade || !floor) return !!trade;
  const at = (event: string) => diary[event]?.at ?? 0;
  return at(floorEvent(floor)) > at(tradeEvent(trade));
}

/** As many lines as may be made ahead: fewer than the voices keep. */
const AHEAD = 30;
/** What may be said next, the likeliest first. `voice` is a cast id or 'you'. */
export function tradeLines(trade: Trade, moods: Moods, isAnswered: boolean): { text: string; voice: string }[] {
  const now = isAnswered ? goOnTrade(trade, () => 0) : trade;
  if (now.ending) return [];
  const scene = sceneOf(now);
  const theirs = ({ speaker, line }: Heard) => ({ text: line.en, voice: speaker });
  const both = (who: string, list: Wording[]) =>
    list.flatMap(({ text, trap, reaction, step }) => [
      ...(trap ? [] : [{ text, voice: 'you' }]),
      theirs({ speaker: who, line: step < 0 && moods[who] + step <= ENOUGH && now.step !== 'close' ? enough[who].say : reaction }),
    ]);
  const [good, rest]: [ReturnType<typeof both>, ReturnType<typeof both>] = [[], []];
  if (now.step === 'push' || now.step === 'close') good.push(...both(now.who!, wordings(now)));
  else {
    // Whoever you have turned to comes first.
    for (const person of openPeople(now).toSorted((a, b) => Number(b.id === now.who) - Number(a.id === now.who))) {
      const { id } = person;
      const offers = offersFor(now, id).toSorted((a, b) => Number(!!b.offers[id].yes) - Number(!!a.offers[id].yes)).map((item) => offerWords(now, id, item));
      if (knowsAll(now, person)) good.push(...both(id, offers.map(([linked]) => linked)));
      else {
        const [best, ...poor] = questions(now, id).filter((one) => !now.tried.includes(`${id}-${one.id}`));
        good.push(...both(id, [best]));
        rest.push(...both(id, poor), ...both(id, offers.map(([linked]) => linked)));
      }
      rest.push(...both(id, offers.flatMap(([, ...others]) => others.filter((one) => !now.tried.includes(one.id)))));
    }
    if (now.turns >= CLOSE_FROM && openPeople(now).length > 0) good.push(...both(closerOf(now), goodbyes(now, closerOf(now)).slice(0, 1)));
  }
  const first = now.step === 'hear' ? [theirs({ speaker: scene.people[1].id, line: scene.people[1].position.say })] : now.heard !== trade.heard ? [theirs(now.heard)] : [];
  const lines = [...first, ...good, ...rest];
  return lines.filter(({ text, voice }, i) => lines.findIndex((line) => line.text === text && line.voice === voice) === i).slice(0, AHEAD);
}
