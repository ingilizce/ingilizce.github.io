import type { CSSProperties } from 'react';
import { isPleased } from '../game/dream';
import { lastAnswer } from '../game/repair';
import type { Bilingual, CastMember } from '../game/schema';
import type { Mood } from '../game/types';
import { useGame } from '../stores/game';
import { T } from './text';

const MOOD: Record<Mood, Bilingual> = {
  [-2]: { en: 'Had enough', tr: 'Sabrı taştı' },
  [-1]: { en: 'Cooling', tr: 'Soğuyor' },
  0: { en: 'Neutral', tr: 'Kararsız' },
  1: { en: 'Warming', tr: 'Isınıyor' },
  2: { en: 'With you', tr: 'Senden yana' },
};

const SEATS = ['left', 'middle', 'right'] as const;
const bySeat = (a: CastMember, b: CastMember) => SEATS.indexOf(a.seat) - SEATS.indexOf(b.seat);

/** The three people in the order they sit, so each name stands under its owner. */
export default function Cast({ show }: { show: 'role' | 'mood' }) {
  const cast = useGame((s) => s.situation!.cast);
  const moods = useGame((s) => s.moods);
  const mode = useGame((s) => s.mode);
  const answer = useGame(lastAnswer);
  const isRepair = useGame((s) => !!s.repair?.chosen);
  return (
    <ul className="cast" aria-label="Around the table">
      {cast.toSorted(bySeat).map(({ id, name, role, seat }) => {
        const mood = moods[id] ?? 0;
        return (
          <li key={id} data-seat={seat}>
            {show === 'mood' && answer?.reaction?.speaker === id && (
              <span key={isRepair ? 'repair' : 'answer'} className={isPleased(mode, answer.correct) ? 'flash flash--good' : 'flash'} />
            )}
            <strong>{name}</strong>
            {show === 'role' ? (
              <span className="role">
                <T {...role} />
              </span>
            ) : (
              <>
                <span className="mood">
                  <span className="sr-only">: </span>
                  <T {...MOOD[mood]} />
                </span>
                <span className="gauge" style={{ '--mood': mood } as CSSProperties} aria-hidden="true" />
              </>
            )}
          </li>
        );
      })}
    </ul>
  );
}
