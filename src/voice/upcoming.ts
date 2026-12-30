import puzzled from '../content/puzzled.json';
import { silence } from '../game/recall';
import type { Folk } from '../game/schema';
import type { GameState } from '../game/types';

/** `voice` is a voice of Kitten TTS, or 'you'. `name` is yours, if the line calls you by it. */
export type Line = { text: string; voice: string; name?: string };

/** What may be said next in a meeting, the likeliest first, so it can be made while you think. */
export function upcoming({ screen, situation, rounds, index, feedback }: GameState): Line[] {
  if (screen !== 'meeting' || !situation) return [];
  const voiceOf = (id: string) => situation.cast.find((member) => member.id === id)!.voice;
  const round = rounds[index];
  const next = rounds[index + 1];
  const lines: Line[] = [];
  if (!feedback && round.kind !== 'decode') {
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
  return lines;
}

export const helloLines = (one: Folk[number]): Line[] => one.lines.map(({ en }) => ({ text: en, voice: one.voice }));
