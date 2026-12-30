import puzzled from '../content/puzzled.json';
import { bestOf } from '../game/room';
import type { Folk } from '../game/schema';
import type { GameState } from '../game/types';

/** `voice` is a voice of Kitten TTS, or 'you'. `name` is yours, if the line calls you by it. */
export type Line = { text: string; voice: string; name?: string };

/** What may be said next in a meeting, the likeliest first, so it can be made while you think. */
export function upcoming({ screen, situation, rounds, index, feedback, repair }: GameState): Line[] {
  if (screen !== 'meeting' || !situation) return [];
  const voiceOf = (id: string) => situation.cast.find((member) => member.id === id)!.voice;
  const round = rounds[index];
  const next = rounds[index + 1];
  const lines: Line[] = [];
  if (!feedback && round.kind === 'room') {
    // Whichever you choose, you say it and they react.
    const best = bestOf(round);
    for (const { text, reaction } of [best, ...round.options.filter((o) => o !== best)]) {
      lines.push({ text, voice: 'you' }, { text: reaction.en, voice: voiceOf(round.speaker) });
    }
  } else if (!feedback && round.kind !== 'decode') {
    const phrase = situation.phrases.find((p) => p.id === round.phraseId)!;
    const right = round.kind === 'build' ? round.reaction : round.options.find((o) => o.correct)!.reaction!;
    const wrong = phrase.traps.map((trap) => trap.reaction.en);
    if (round.kind === 'build') wrong.unshift(puzzled[index % puzzled.length].en);
    lines.push({ text: phrase.text, voice: 'you' });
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

export const helloLines = (one: Folk[number]): Line[] => one.lines.map(({ en }) => ({ text: en, voice: one.voice }));
