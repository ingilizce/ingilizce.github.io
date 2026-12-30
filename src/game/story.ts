/** The rules of a branching meeting. Each turn becomes an ordinary reply round, added when the answer before it is given. Pure. */
import launch from '../content/scenes/story-launch.json';
import { recordAnswer } from './progress';
import type { Bilingual, Situation } from './schema';
import { shuffle } from './session';
import type { Facts, Story, StoryOption, StoryTurn, When } from './storySchema';
import type { GameState, Mood, Progress, Round, Tale } from './types';

type ReplyRound = Extract<Round, { kind: 'reply' }>;
type Moods = Record<string, Mood>;
type Random = () => number;

const stories = [launch as unknown as Story];

/** The story told with this situation, if there is one. */
export const findStory = (situationId: string | undefined): Story | null => stories.find((s) => s.situation === situationId) ?? null;

/** From here on they would rather have lunch than decide anything with you. */
const ANGRY = -2;
const roomOf = (moods: Moods) => (Object.values(moods).reduce((sum: number, mood) => sum + mood, 0) <= ANGRY ? 'angry' : 'calm');

export function holds(when: When, facts: Facts): boolean {
  if (!when) return true;
  if (Array.isArray(when)) return when.some((one) => holds(one, facts));
  return Object.entries(when).every(([name, value]) => [value].flat().includes(facts[name]));
}
const firstThat = <T extends { when?: When }>(items: T[], facts: Facts) => items.find((item) => holds(item.when, facts));

export const turnOf = (story: Story, id: string): StoryTurn => story.turns.find((turn) => turn.id === id)!;

/** The turn an answer leads to, or null at the end. `facts` already include what the answer changes. */
export const nextTurn = (turn: StoryTurn, option: StoryOption, facts: Facts): string | null =>
  option.next ?? firstThat(turn.next ?? [], facts)?.turn ?? null;

const isGood = (option: StoryOption) => 'phrase' in option && !option.costly;
const textOf = (option: StoryOption, situation: Situation) =>
  'phrase' in option ? situation.phrases.find((p) => p.id === option.phrase)!.text : 'say' in option ? option.say : option.text;

const lineOf = (turn: StoryTurn, facts: Facts) => firstThat(turn.lines, facts)!.say;

function roundOf(turn: StoryTurn, situation: Situation, facts: Facts, random: Random): ReplyRound {
  const best = turn.options.find(isGood) as Extract<StoryOption, { phrase: string }>;
  const options = turn.options.map((option, i) => ({
    id: `${turn.id}-${i}`,
    text: textOf(option, situation),
    correct: !('trap' in option),
    trap: 'trap' in option ? option.trap : null,
    ...(!isGood(option) && !('trap' in option) && { isCostly: true }),
    why: option.why,
    reaction: option.reaction.say,
  }));
  return { id: turn.id, kind: 'reply', phraseId: best.phrase, speaker: turn.speaker, line: lineOf(turn, facts), isReturn: false, options: shuffle(options, random) };
}

export function beginStory(story: Story, situation: Situation, random: Random): { rounds: Round[]; tale: Tale } {
  const { turn, facts } = story.start;
  return { rounds: [roundOf(turnOf(story, turn), situation, facts, random)], tale: { facts, used: [], ending: null } };
}

/** A good answer warms the speaker, a costly one is only business, and a weak one makes nobody angry: you simply lose the point. */
function moodAfter(moods: Moods, turn: StoryTurn, option: StoryOption): Moods {
  const usual = isGood(option) ? 1 : 'trap' in option && option.trap !== 'too-weak' ? -1 : 0;
  const changes: Record<string, number> = { [turn.speaker]: usual, ...option.moods };
  return Object.fromEntries(Object.entries(moods).map(([id, mood]) => [id, Math.max(-2, Math.min(2, mood + (changes[id] ?? 0))) as Mood]));
}

/** What an answer does: to the table, to the people, and where it leads. */
export function takeTurn(turn: StoryTurn, option: StoryOption, before: Facts, moodsBefore: Moods) {
  const moods = moodAfter(moodsBefore, turn, option);
  const facts = { ...before, ...option.changes };
  return { moods, facts, next: nextTurn(turn, option, facts) };
}

/** Everything that changes in the game when a story round is answered. `said` is the line heard in your voice: after a miss, the phrase you needed. */
export function answerStory(state: GameState, optionId: string, now: number, random: Random) {
  const { rounds, index, missed, situation } = state;
  const [story, tale] = [findStory(situation!.id)!, state.tale!];
  const round = rounds[index] as ReplyRound;
  const chosen = round.options.find((o) => o.id === optionId)!;
  const turn = turnOf(story, round.id);
  const option = turn.options[Number(optionId.slice(round.id.length + 1))];
  const { moods, facts, next } = takeTurn(turn, option, tale.facts, state.moods);
  const phraseId = 'phrase' in option ? option.phrase : round.phraseId;
  /** A costly line of your own says nothing about how well you know the phrase. */
  const isTested = 'phrase' in option || 'trap' in option;
  const progress: Progress = isTested ? recordAnswer(state.progress, phraseId, chosen.correct, now) : state.progress;
  return {
    progress,
    said: chosen.correct ? chosen.text : situation!.phrases.find((p) => p.id === phraseId)!.text,
    change: {
      feedback: { correct: chosen.correct, answer: chosen.text, phraseId, why: option.why, reaction: { speaker: round.speaker, line: option.reaction.say } },
      missed: chosen.correct || missed.includes(phraseId) ? missed : [...missed, phraseId],
      moods,
      rounds: next ? [...rounds, roundOf(turnOf(story, next), situation!, facts, random)] : rounds,
      tale: { ...tale, facts, used: 'phrase' in option ? [...tale.used, option.phrase] : tale.used },
    },
  };
}

export const endingOf = (story: Story, facts: Facts, moods: Moods) => firstThat(story.endings, { ...facts, room: roomOf(moods) })!;
export const findEnding = (story: Story, id: string | null | undefined) => story.endings.find((ending) => ending.id === id) ?? null;

/** How it ended, in words: what happened, why, and something you did. */
export function tellEnding(story: Story, facts: Facts, moods: Moods): Bilingual {
  const all = { ...facts, room: roomOf(moods) };
  const ending = endingOf(story, facts, moods);
  const parts = [ending.story, firstThat(ending.notes, all), firstThat(story.echoes, all)].filter((part) => !!part);
  return { en: parts.map(({ en }) => en).join(' '), tr: parts.map(({ tr }) => tr).join(' ') };
}

/** What stands on the table now, in the order of the content. */
export const onTable = (story: Story, facts: Facts) =>
  Object.entries(story.table).map(([name, values]) => ({ name, value: facts[name], text: values[facts[name]] }));

/** How many turns may still come, this one included. */
export function longestFrom(story: Story, id: string): number {
  const turn = turnOf(story, id);
  const ahead = [...turn.options.map((option) => option.next), ...(turn.next ?? []).map((one) => one.turn)].filter((next) => next !== undefined);
  return 1 + Math.max(0, ...ahead.map((next) => longestFrom(story, next)));
}

/** How many ticks the bar shows. A story does not know its length, so it shows the longest way that is still open. */
export function roundCount({ tale, situation, rounds, index }: GameState): number {
  if (!tale || !rounds[index]) return rounds.length;
  return index + longestFrom(findStory(situation!.id)!, rounds[index].id);
}

/** What may be said next, the likeliest first: the best answer and where it leads, then the other two. `voice` is a cast id or 'you'. */
export function storyLines({ tale, situation, rounds, index, moods }: GameState): { text: string; voice: string }[] {
  const story = findStory(situation!.id)!;
  const turn = turnOf(story, rounds[index].id);
  const lines = turn.options.toSorted((a, b) => Number(isGood(b)) - Number(isGood(a))).flatMap((option) => {
    const { facts, next } = takeTurn(turn, option, tale!.facts, moods);
    const mine = 'trap' in option ? [] : [{ text: textOf(option, situation!), voice: 'you' }];
    const follow = next ? [{ text: lineOf(turnOf(story, next), facts).en, voice: turnOf(story, next).speaker }] : [];
    return [...mine, { text: option.reaction.say.en, voice: turn.speaker }, ...follow];
  });
  return lines.filter(({ text }, i) => lines.findIndex((line) => line.text === text) === i);
}
