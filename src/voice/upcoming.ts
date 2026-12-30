import puzzled from '../content/puzzled.json';
import { askLines } from '../game/ask';
import { floorLines } from '../game/floor';
import { silence } from '../game/recall';
import { bestOf } from '../game/room';
import type { Folk } from '../game/schema';
import { storyLines } from '../game/story';
import { tradeLines } from '../game/trade';
import { tuneLines } from '../game/tune';
import type { GameState } from '../game/types';

/** `voice` is a voice of Kitten TTS, or 'you'. `name` is yours, if the line calls you by it. `isFast`: at full speed, not slowed for learners. */
export type Line = { text: string; voice: string; name?: string; isFast?: boolean };

/** What may be said next in a meeting, the likeliest first, so it can be made while you think. */
export function upcoming(state: GameState): Line[] {
  const { screen, situation, rounds, index, feedback, repair } = state;
  if (screen !== 'meeting' || !situation) return [];
  const voiceOf = (id: string) => situation.cast.find((member) => member.id === id)!.voice;
  if (state.floor) return floorLines(state.floor, !!feedback).map(({ text, voice }) => ({ text, voice: voice === 'you' ? voice : voiceOf(voice) }));
  if (state.trade) return tradeLines(state.trade, state.moods, !!feedback).map(({ text, voice }) => ({ text, voice: voice === 'you' ? voice : voiceOf(voice) }));
  if (state.tale && !feedback) return storyLines(state).map(({ text, voice }) => ({ text, voice: voice === 'you' ? voice : voiceOf(voice) }));
  const round = rounds[index];
  const next = rounds[index + 1];
  const lines: Line[] = [];
  if (!feedback && (round.kind === 'ask' || round.kind === 'tune')) {
    lines.push(...(round.kind === 'ask' ? askLines(round, state.asked) : tuneLines(round)).map(({ text, voice }) => ({ text, voice: voice === 'you' ? voice : voiceOf(voice) })));
  } else if (!feedback && round.kind === 'room') {
    // Whichever you choose, you say it and they react.
    const best = bestOf(round);
    for (const { text, reaction } of [best, ...round.options.filter((o) => o !== best)]) {
      lines.push({ text, voice: 'you' }, { text: reaction.en, voice: voiceOf(round.speaker) });
    }
  } else if (!feedback && round.kind !== 'decode' && round.kind !== 'room' && round.kind !== 'ask' && round.kind !== 'tune') {
    const phrase = situation.phrases.find((p) => p.id === round.phraseId)!;
    const best = round.kind === 'reply' ? round.options.find((o) => o.correct)! : null;
    const right = round.kind === 'reply' ? best!.reaction! : round.reaction;
    // In a dream the options have reactions of their own, and what you should say is not the phrase.
    const wrong = round.kind === 'reply' ? round.options.filter((o) => o !== best).map((o) => o.reaction!.en) : phrase.traps.map((trap) => trap.reaction.en);
    if (round.kind !== 'reply') wrong.unshift(puzzled[index % puzzled.length].en);
    if (round.kind === 'recall') wrong.splice(1, 0, silence[index % silence.length].say.en);
    lines.push({ text: best?.text ?? phrase.text, voice: 'you' });
    lines.push(...[right.en, ...wrong].map((text) => ({ text, voice: voiceOf(round.speaker) })));
  }
  if (next) lines.push({ text: next.line.en, voice: voiceOf(next.speaker) });
  if (feedback && repair && !repair.chosen) {
    for (const { said, reaction } of repair.options.toSorted((a, b) => Number(b.correct) - Number(a.correct))) {
      lines.push(...said.map((text) => ({ text, voice: 'you' })), { text: reaction.line.en, voice: voiceOf(reaction.speaker) });
    }
  }
  return lines;
}

export const helloLines = (one: Folk[number], lines = one.lines): Line[] => lines.map(({ en }) => ({ text: en, voice: one.voice }));
