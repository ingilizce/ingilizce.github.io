import { useEffect, useRef } from 'react';
import { canNap, dream } from '../game/dream';
import { findSituation } from '../game/content';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import '../styles/dream.css';
import Icon from './Icon';
import Sheet from './Sheet';
import { Flip, T, Turkish } from './text';
import { useGuard } from './useGuard';

export const useIsDream = () => useGame((s) => s.mode === 'dream');

/** Stands before the question, so that nobody takes the rude answers for advice. */
export function DreamTag() {
  return (
    <span className="dream-tag">
      <T en="Dream" tr="Rüya" />
    </span>
  );
}

/** Offered once the situation has been played awake. */
function useNap(situationId: string) {
  const isOffered = useGame((s) => canNap(findSituation(situationId), s.progress));
  const sleep = () => {
    useGame.getState().openBriefing(situationId, 'dream');
    // From a briefing to a briefing the screen stays the same, so the menu would stay open.
    useMenu.getState().close();
  };
  return isOffered ? sleep : null;
}

/** In the list of places, under the situation it belongs to. */
export function NapPlace({ situationId }: { situationId: string }) {
  const sleep = useNap(situationId);
  if (!sleep) return null;
  return (
    <button type="button" className="menu-item nap" data-wood="light" onClick={sleep}>
      <Icon name="moon" />
      <span>
        <T en="Take a nap" tr="Biraz kestir" />
        <small>
          <T en="Dream it again, without good manners." tr="Aynısını rüyanda gör, ama kibarlık yasak." />
        </small>
      </span>
    </button>
  );
}

/** On the result screen, after the real thing. */
export function NapOffer({ situationId }: { situationId: string }) {
  const sleep = useNap(situationId);
  const isReady = useGuard();
  if (!sleep) return null;
  return (
    <section className="nap-offer">
      <p>
        <T en="Tired of good manners? In a dream they are forbidden." tr="Kibarlıktan yoruldun mu? Rüyada yasak." />
      </p>
      <button type="button" className="plain" onClick={() => isReady() && sleep()}>
        <Icon name="moon" />
        <T en="Take a nap" tr="Biraz kestir" />
      </button>
    </section>
  );
}

/** You wake up, and take only the polite lines with you. */
export function DreamResult() {
  const situation = useGame((s) => s.situation!);
  const ending = useGame((s) => s.ending!);
  const rounds = useGame((s) => s.rounds);
  const { openMap, start } = useGame.getState();
  const isReady = useGuard();
  const story = useRef<HTMLDivElement>(null);
  useEffect(() => story.current?.focus({ preventScroll: true }), []);

  const phrases = situation.phrases.filter((phrase) => rounds.some((round) => round.phraseId === phrase.id));
  return (
    <Sheet
      className="result"
      actions={
        <div className="actions dream-actions">
          <button type="button" className="primary" onClick={() => isReady() && openMap()}>
            <T en="Wake up" tr="Uyan" />
          </button>
          <button type="button" className="primary primary--quiet" onClick={() => isReady() && start()}>
            <T en="Five more minutes" tr="Beş dakika daha" />
          </button>
        </div>
      }
    >
      <div ref={story} tabIndex={-1} className="story">
        <Flip text={dream.endings[ending]} />
      </div>
      <section className="used">
        <h2>
          <T en="Awake, you say it like this" tr="Uyanıkken böyle söylersin" />
        </h2>
        <ul>
          {phrases.map((phrase) => (
            <li key={phrase.id}>
              <Turkish value={false}>
                <Flip text={{ en: phrase.text, tr: phrase.tr }} />
              </Turkish>
            </li>
          ))}
        </ul>
      </section>
    </Sheet>
  );
}
