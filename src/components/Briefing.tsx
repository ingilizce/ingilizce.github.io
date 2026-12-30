import { useEffect, useRef } from 'react';
import { dream } from '../game/dream';
import { useGame } from '../stores/game';
import { useMessages } from '../stores/messages';
import { usePromises } from '../stores/promises';
import { MessageScene } from './Messages';
import { PromiseScene } from './Promises';
import { Listeners } from './Room';
import { StoryOffer } from './Story';
import Sheet from './Sheet';
import { Flip, T } from './text';

export default function Briefing() {
  const { brief, goal } = useGame((s) => (s.mode === 'dream' ? dream : s.situation!));
  const start = useGame((s) => s.start);
  const mode = useGame((s) => s.mode);
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // Somebody who has something to say to you comes first.
    if (!usePromises.getState().scene && !useMessages.getState().scene) button.current?.focus({ preventScroll: true });
  }, []);
  return (
    <Sheet
      className="briefing"
      actions={
        <div className="actions">
          <button ref={button} type="button" className="primary" onClick={start}>
            <T en="Start" tr="Başla" />
          </button>
          <StoryOffer />
        </div>
      }
    >
      <PromiseScene />
      <MessageScene />
      <Flip text={brief} />
      <div className="goal">
        <h2>
          <T en="Your part" tr="Senin rolün" />
        </h2>
        <Flip text={goal} />
      </div>
      {mode === 'talk' && <Listeners />}
    </Sheet>
  );
}
