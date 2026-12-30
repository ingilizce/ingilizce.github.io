import { useEffect, useState } from 'react';
import { useWorld } from '../stores/world';
import { T } from './text';

/** After this long, in milliseconds, you may go in without the 3D forest; it comes when it comes. */
const PATIENCE = 8000;

/** Covers the game until the forest is drawn. The Nut Express brings it: the basket is as far along the rope as the download. */
export default function Loading({ isOver, onSkip }: { isOver: boolean; onSkip: () => void }) {
  const loaded = useWorld((s) => s.loaded);
  const [isSlow, setIsSlow] = useState(false);
  useEffect(() => {
    if (isOver) return;
    const timer = setTimeout(() => setIsSlow(true), PATIENCE);
    return () => clearTimeout(timer);
  }, [isOver]);
  const share = isOver ? 1 : loaded;
  return (
    <div className="loading" data-over={isOver || undefined} inert={isOver}>
      <p className="loading-name" lang="tr">
        Pragmatik İngilizce
      </p>
      <div
        className="line-ride"
        role="progressbar"
        aria-label="Opening the forest"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(share * 100)}
      >
        <span className="line-rope" />
        <span className="line-track">
          <span className="line-car" style={{ transform: `translateX(${share * 100}%)` }}>
            <svg viewBox="0 0 48 60" aria-hidden="true">
              <path d="M24 5L9 33M24 5l15 28" fill="none" stroke="#a87b4a" strokeWidth="2.5" />
              <circle cx="24" cy="5" r="4.5" fill="#4c3037" />
              <path d="M15 32c0-7 4-11 9-13 5 2 9 6 9 13z" fill="#c98a3c" />
              <path d="M14 27c1-7 5-10 10-10s9 3 10 10z" fill="#6d4636" />
              <path d="M5 32h38l-5 23H10z" fill="#dcb987" />
              <path d="M5 32h38l-1.3 6H6.3z" fill="#a87b4a" />
              <path d="M19 38l1.5 17M29 38l-1.5 17M8 46h32" fill="none" stroke="#a87b4a" strokeWidth="2" />
            </svg>
          </span>
        </span>
      </div>
      <p>
        <T en="Opening the forest…" tr="Orman açılıyor…" />
      </p>
      <div className="loading-slow" aria-live="polite">
        {isSlow && !isOver && (
          <button type="button" className="plain" onClick={onSkip}>
            <T en="This is slow. Go in without the 3D view" tr="Uzun sürdü. 3D görüntüyü beklemeden gir" />
          </button>
        )}
      </div>
    </div>
  );
}
