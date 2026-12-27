import { useEffect, useRef } from 'react';
import { MOVABLES, SPOTS } from '../lesson/words';
import { useLesson } from '../stores/lesson';
import { tileStyle } from './Sentence';

/**
 * Everything dragging does, with buttons: choose an object, then a place.
 * Appears when focused, or always when `open` (the 3D room could not load).
 */
export default function Mover({ open }: { open: boolean }) {
  const held = useLesson((s) => s.held);
  const pick = useLesson((s) => s.pick);
  const setHover = useLesson((s) => s.setHover);
  const drop = useLesson((s) => s.drop);
  const root = useRef<HTMLDivElement>(null);
  /** The object picked with these buttons, as opposed to one dragged in the room. */
  const picked = useRef<string | null>(null);

  // Picking and dropping replace the buttons, so focus follows to the new ones.
  useEffect(() => {
    if (!picked.current) return;
    if (held) root.current?.querySelector('button')?.focus();
    else {
      const lost = !document.activeElement || document.activeElement === document.body;
      if (lost) root.current?.querySelector<HTMLElement>(`[data-noun="${picked.current}"]`)?.focus();
      picked.current = null;
    }
  }, [held]);

  return (
    <div
      ref={root}
      className="mover"
      data-open={open || undefined}
      role="group"
      aria-label={held ? 'Nereye koyalım? Vazgeçmek için Escape' : 'Eşyayı düğmelerle taşı'}
      onBlur={(e) => {
        // Leaving the buttons half-way puts the object back.
        if (picked.current && e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) {
          picked.current = null;
          drop(null);
        }
      }}
    >
      {held
        ? SPOTS.map((spot) => (
            <button
              key={`${spot.prep} ${spot.anchor}`}
              type="button"
              lang="en"
              className="tile tile--spot"
              style={tileStyle(spot.anchor)}
              onFocus={() => setHover(spot)}
              onClick={() => drop(spot)}
            >
              {spot.prep} the {spot.anchor}
            </button>
          ))
        : MOVABLES.map((movable) => (
            <button
              key={movable}
              type="button"
              lang="en"
              className="tile"
              data-noun={movable}
              style={tileStyle(movable)}
              onClick={() => {
                picked.current = movable;
                pick(movable);
              }}
            >
              {movable}
            </button>
          ))}
    </div>
  );
}
