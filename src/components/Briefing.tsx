import { useEffect, useRef } from 'react';
import { dream } from '../game/dream';
import { useGame } from '../stores/game';
import { Listeners } from './Room';
import { StoryOffer } from './Story';
import { Flip, T } from './text';

export default function Briefing() {
  const { brief, goal } = useGame((s) => (s.mode === 'dream' ? dream : s.situation!));
  const start = useGame((s) => s.start);
  const mode = useGame((s) => s.mode);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return (
    <div className="briefing">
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
