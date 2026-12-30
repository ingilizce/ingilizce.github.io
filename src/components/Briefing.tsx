import { useEffect, useRef } from 'react';
import { dream } from '../game/dream';
import { useGame } from '../stores/game';
import { usePromises } from '../stores/promises';
import { PromiseScene } from './Promises';
import { Listeners } from './Room';
import { StoryOffer } from './Story';
import { Flip, T } from './text';

export default function Briefing() {
  const { brief, goal } = useGame((s) => (s.mode === 'dream' ? dream : s.situation!));
  const start = useGame((s) => s.start);
  const mode = useGame((s) => s.mode);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Somebody who wants to know about a promise comes first.
    if (!usePromises.getState().scene) button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <div className="briefing">
      <PromiseScene />
      <Flip text={brief} />
      <div className="goal">
        <h2>
          <T en="Your part" tr="Senin rolün" />
        </h2>
        <Flip text={goal} />
      </div>
      {mode === 'talk' && <Listeners />}
      <div className="actions">
        <button ref={button} type="button" className="primary" onClick={start}>
          <T en="Start" tr="Başla" />
        </button>
        <StoryOffer />
      </div>
    </div>
  );
}
