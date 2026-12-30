import { isPleased } from '../game/dream';
import { heardIn } from '../game/floor';
import type { OverheardLine } from '../game/overhearSchema';
import { lastAnswer, partsOf } from '../game/repair';
import { trying, type Face } from '../game/tune';
import type { GameState } from '../game/types';
import { heardAt, type Heard } from '../stores/voice';
import { tableSituation } from '../stores/world';

export type Seat = 'left' | 'middle' | 'right';
export const SEATS: Seat[] = ['left', 'middle', 'right'];

type Voice = Seat | 'you';
type Beat = { voice: Voice; from: number; to: number };

/** The browser's own voices give no reliable end signal, and sound may be off, so the length comes from the text. */
const secondsFor = (text: string) => 0.5 + text.length * 0.064;

const seatOf = (s: GameState, id: string): Voice => s.situation?.cast.find((c) => c.id === id)?.seat ?? 'you';

/** Who talks when, in seconds, in the same order as src/components/useSpeech.ts plays it. A repeated line has no reaction. */
export function planBeats(s: GameState, before: GameState | null, now: number): Beat[] {
  let from = now;
  return partsOf(s, before).map(({ text, voice }) => {
    const beat = { voice: seatOf(s, voice), from, to: from + secondsFor(text) };
    from = beat.to + 0.15;
    return beat;
  });
}

/** The same for one line at the table while you walk or hide. Nobody there talks if a neighbour does. */
export function planLine(line: OverheardLine | null, now: number): Beat[] {
  const voice = tableSituation.cast.find((c) => c.id === line?.who)?.seat;
  return line && voice ? [{ voice, from: now, to: now + secondsFor(line.say.en) }] : [];
}

export const talkingAt = (beats: Beat[], now: number) => beats.find((b) => now >= b.from && now < b.to)?.voice ?? null;

/** Who is heard at the table right now, in a meeting or on the walk, where no situation is played. The neighbours in the forest have no seat. */
export function seatHeard(s: GameState, heard: Heard | null, now: number): Voice | null {
  const id = heardAt(heard, now)?.voice;
  if (id === 'you') return id;
  return (s.situation ?? tableSituation).cast.find((c) => c.id === id)?.seat ?? null;
}

/** The person this round is about, whom you turn to in a negotiation, or whoever spoke last while you look for a moment to get in. */
export function partner(s: GameState): Seat | null {
  if (s.screen !== 'meeting') return null;
  const { trade, floor, feedback } = s;
  const id = trade ? (trade.who ?? trade.heard.speaker) : floor ? (feedback?.reaction ?? heardIn(floor)).speaker : s.rounds[s.index].speaker;
  const seat = seatOf(s, id);
  return seat === 'you' ? null : seat;
}

/** The pose for what a sentence would do to them: arms folded, all ears, or a hand at the chin. */
const POSE: Record<Face, number> = { hurt: -1.7, listening: 0.6, lost: -1 };

/**
 * The mood a person shows, and a `hint` for the face alone.
 * Whoever answers you reacts to this answer, however good or bad the meeting is so far; the others give a hint of it.
 * After a good repair they thaw, but nobody beams. At the end the whole table shows how the meeting went.
 */
export function moodOf(s: GameState, seat: Seat): { mood: number; hint: number } {
  const id = s.situation?.cast.find((c) => c.seat === seat)?.id;
  const mood = (s.screen !== 'briefing' && id && s.moods[id]) || 0;
  const good = Math.max(mood, 1);
  const bad = Math.min(mood, -1);
  // In a dream the best ending is the one that leaves them furious.
  if (s.screen === 'result') return { mood: s.ending === 'okay' ? mood : isPleased(s.mode, s.ending === 'great') ? good : bad, hint: 0 };
  const now = trying(s);
  if (now && now.who === id) return { mood: POSE[now.face], hint: 0 };
  const last = lastAnswer(s);
  if (s.screen !== 'meeting' || !last?.reaction) return { mood, hint: 0 };
  const { reaction } = last;
  const correct = isPleased(s.mode, last.correct);
  if (reaction.speaker === id) return { mood: !correct ? bad : last === s.feedback ? good : Math.max(mood, 0.6), hint: 0 };
  // Nobody keeps grinning while a colleague is offended.
  return { mood, hint: (correct ? Math.max(mood, -0.6) + 0.6 : Math.min(mood, 0.6) - 0.6) - mood };
}
