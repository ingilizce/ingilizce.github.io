import type { CSSProperties, ReactNode } from 'react';
import { COLORS, type Command, type Noun, type Prep } from '../lesson/words';

export type Draft = { [K in keyof Command]: Command[K] | null };
export type Slot = keyof Command;
export const SLOTS: readonly Slot[] = ['movable', 'prep', 'anchor'];
export const EMPTY: Draft = { movable: null, prep: null, anchor: null };

const INK = '#06251d';
/** Text colour that reaches WCAG AA (4.5:1) on each object's colour. */
const TEXT_ON: Record<Noun, string> = {
  cat: INK,
  ball: '#fff',
  cup: INK,
  box: INK,
  table: '#fff',
  chair: '#fff',
};

/** Nouns take their object's colour; prepositions keep the ink from the stylesheet. */
export const tileStyle = (word: Noun | Prep): CSSProperties | undefined =>
  word in COLORS ? { background: COLORS[word as Noun], color: TEXT_ON[word as Noun] } : undefined;

const SLOT_TR: Record<Slot, string> = { movable: 'Eşya', prep: 'Konum', anchor: 'Yer' };

type Props = {
  kind: 'is' | 'put';
  words: Draft;
  /** Makes the tiles buttons that reopen a slot. */
  onSlot?: (slot: Slot) => void;
  active?: Slot | null;
};

export default function Sentence({ kind, words, onSlot, active }: Props) {
  const tile = (slot: Slot): ReactNode => {
    const word = words[slot];
    const className = word ? 'word' : 'word word--blank';
    const style = word ? tileStyle(word) : undefined;
    if (!onSlot) {
      return (
        <span key={`${slot} ${word}`} className={className} style={style}>
          {word ?? <span className="sr-only">…</span>}
        </span>
      );
    }
    return (
      <button
        key={slot}
        type="button"
        className={className}
        style={style}
        aria-pressed={active === slot}
        onClick={() => onSlot(slot)}
      >
        <span className="sr-only" lang="tr">
          {SLOT_TR[slot]}: {word ? '' : 'boş'}
        </span>
        {word}
      </button>
    );
  };

  return (
    <p className="sentence" lang="en">
      {kind === 'put' ? 'Put the' : 'The'} {tile('movable')} {kind === 'is' && 'is '}
      {tile('prep')} the{' '}
      <span className="keep">{tile('anchor')}.</span>
    </p>
  );
}
