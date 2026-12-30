import '../styles/room.css';
import { useEffect, useRef } from 'react';
import type { Bilingual } from '../game/schema';
import type { Repair as Offer, RepairOption } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import Icon from './Icon';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import { restingScroll } from './useRestingScroll';

const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

const VERDICT: Record<RepairOption['kind'], Bilingual> = {
  good: { en: 'You saved it', tr: 'Durumu toparladın' },
  sorry: { en: 'Too many apologies', tr: 'Fazla özür diledin' },
  defend: { en: 'You defended yourself', tr: 'Savunmaya geçtin' },
};

/** Under the explanation, which stays: three ways to save the moment. */
export default function Repair({ repair, name }: { repair: Offer; name: string }) {
  const mend = useGame((s) => s.mend);
  const isReady = useGuard();
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    heading.current?.parentElement?.scrollIntoView({ block: 'nearest', behavior: isStill() ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = repair.options[Number(e.key) - 1];
      if (option) mend(option.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [repair, mend]);

  return (
    <section className="repair">
      <h2 ref={heading} tabIndex={-1} className="question">
        <T en={`${name} is still looking at you. What do you say now?`} tr={`${name} hâlâ sana bakıyor. Şimdi ne dersin?`} />
      </h2>
      <ol className="choices">
        {repair.options.map(({ id, said }, i) => (
          <li key={id}>
            <button type="button" className="choice" aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && mend(id)}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              <span>{said.join(' ')}</span>
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

/** What came of it. It stands first, and the picture comes back, because there you see it in their face. */
export function Mended({ chosen }: { chosen: RepairOption }) {
  useEffect(() => void window.scrollTo({ top: restingScroll(), behavior: isStill() ? 'auto' : 'smooth' }), []);
  return (
    <div id="mended" className="why mended">
      <h2 className="verdict">
        <Icon name={chosen.correct ? 'right' : 'almost'} />
        <T {...VERDICT[chosen.kind]} />
      </h2>
      <Flip text={chosen.why} />
    </div>
  );
}
