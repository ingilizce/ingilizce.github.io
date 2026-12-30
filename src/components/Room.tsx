import '../styles/room.css';
import { useState } from 'react';
import { listeningOf, STAKES } from '../game/room';
import type { RoomRound } from '../game/types';
import { useGame } from '../stores/game';
import { Flip, T } from './text';

/** How each of the three likes to be spoken to. Shown before a meeting. */
export function Listeners() {
  const cast = useGame((s) => s.situation!.cast);
  const known = cast.flatMap(({ id, name, seat }) => {
    const how = listeningOf(id);
    return how ? [{ id, name, seat, how }] : [];
  });
  if (known.length === 0) return null;
  return (
    <section className="listeners">
      <h2>
        <T en="How they listen" tr="Kiminle nasıl konuşmalı" />
      </h2>
      <ul>
        {known.map(({ id, name, seat, how }) => (
          <li key={id} data-seat={seat}>
            <strong>{name}</strong>
            <Flip text={how} />
          </li>
        ))}
      </ul>
      <Flip text={STAKES} />
    </section>
  );
}

/** How this one likes to be spoken to, one tap away. */
export function Listener({ id }: { id: string }) {
  const { name, seat } = useGame((s) => s.situation!.cast.find((member) => member.id === id)!);
  const [isOpen, setIsOpen] = useState(false);
  const how = listeningOf(id);
  if (!how) return null;
  return (
    <div className="listener" data-seat={seat}>
      <button type="button" className="plain" aria-expanded={isOpen} aria-controls="listener-note" onClick={() => setIsOpen(!isOpen)}>
        <T en={`How does ${name} listen?`} tr={`${name} nasıl dinler?`} />
      </button>
      <div id="listener-note" hidden={!isOpen}>
        <Flip text={how} />
        <Flip text={STAKES} />
      </div>
    </div>
  );
}

/** What you want to say, and the note about this listener. */
export function Intent({ round }: { round: Pick<RoomRound, 'intent' | 'speaker'> }) {
  return (
    <>
      <div className="intent">
        <Flip text={round.intent} />
      </div>
      <Listener id={round.speaker} />
    </>
  );
}
