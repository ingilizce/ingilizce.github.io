import { findFloor } from '../game/floor';
import { findTrade } from '../game/trade';
import { useGame } from '../stores/game';
import { T } from './text';
import { useGuard } from './useGuard';

/** "Take the floor" and the negotiation share one place in the list, so the briefing of each leads to the other. */
export default function Other({ to, situationId }: { to: 'floor' | 'trade'; situationId: string }) {
  const isReady = useGuard();
  const scene = to === 'floor' ? findFloor(situationId) : findTrade(situationId);
  if (!scene) return null;
  const { title } = scene;
  return (
    <button type="button" className="plain" onClick={() => isReady() && useGame.getState().openBriefing(situationId, to)}>
      {to === 'floor' ? <T en={`Or take the floor: ${title.en}`} tr={`Ya da söz al: ${title.tr}`} /> : <T en={`Or negotiate: ${title.en}`} tr={`Ya da pazarlık et: ${title.tr}`} />}
    </button>
  );
}
