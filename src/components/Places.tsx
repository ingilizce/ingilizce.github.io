import { findSituation, roadmap } from '../game/content';
import { KNOWN } from '../game/practice';
import { isTradeNext } from '../game/trade';
import type { Bilingual, Roadmap } from '../game/schema';
import type { Ending } from '../game/types';
import { useCalls } from '../stores/calls';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useOverhear } from '../stores/overhear';
import Call, { PhonePlace } from './Call';
import { NapPlace } from './Dream';
import { FloorStop } from './Floor';
import Neighbours, { Visit, useVisit } from './Neighbours';
import Overhear, { HidingPlaces } from './Overhear';
import { Handover, PromiseList, useHandover } from './Promises';
import Saves from './Saves';
import { StoryStop } from './Story';
import { T } from './text';
import { TradeStop } from './Trade';

type Stop = Roadmap['tracks'][number]['stops'][number];

const BEST: Record<Ending, Bilingual> = {
  great: { en: 'Best ending: they were with you.', tr: 'En iyi sonun: senden yanaydılar.' },
  okay: { en: 'Best ending: you got through it.', tr: 'En iyi sonun: idare ettin.' },
  bad: { en: 'Best ending so far: you lost them.', tr: 'Şimdilik en iyi sonun: onları kaybettin.' },
};

function Progress({ situationId }: { situationId: string }) {
  const phrases = findSituation(situationId)?.phrases ?? [];
  const saved = useGame((s) => s.progress);
  const played = saved.situations[situationId];
  const boxes = phrases.map((phrase) => saved.phrases[phrase.id]?.box);
  const tried = boxes.filter((box) => box !== undefined).length;
  const known = boxes.filter((box) => box !== undefined && box >= KNOWN).length;
  return (
    <>
      <span className="cells" aria-hidden="true">
        {boxes.map((box, i) => (
          <span key={i} data-box={box} />
        ))}
      </span>
      <span className="count">
        {tried === 0 ? (
          <T en={`${phrases.length} phrases to learn`} tr={`Öğrenecek ${phrases.length} kalıp`} />
        ) : (
          <T
            en={`${tried} of ${phrases.length} phrases tried, ${known} known well.`}
            tr={`${phrases.length} kalıptan ${tried} tanesini denedin, ${known} tanesini iyi biliyorsun.`}
          />
        )}{' '}
        {played && <T {...BEST[played.best]} />}
      </span>
    </>
  );
}

function ReadyStop({ stop, number }: { stop: Stop; number: number }) {
  const open = () => {
    useGame.getState().openBriefing(stop.situation!);
    // From one briefing to another the screen stays the same, so the menu would stay open.
    useMenu.getState().close();
  };
  return (
    <button type="button" className="ready" data-wood="teal" onClick={open}>
      <span className="number">{number}</span>
      <span className="ready-title">
        <T {...stop.title} />
      </span>
      <Progress situationId={stop.situation!} />
    </button>
  );
}

/** One place for two conversations: they take turns, and each leads to the other. */
function Side({ situationId }: { situationId: string }) {
  const isTrade = useGame((s) => isTradeNext(situationId, s.progress));
  return isTrade ? <TradeStop situationId={situationId} /> : <FloorStop situationId={situationId} />;
}

function Track({ title, stops }: Roadmap['tracks'][number]) {
  const firstLater = stops.findIndex((stop) => !stop.situation);
  return (
    <section className="track">
      <h3 data-wood="dark">
        <T {...title} />
      </h3>
      <ol>
        {stops.map((stop, i) => (
          <li key={stop.id}>
            {stop.situation ? (
              <>
                <ReadyStop stop={stop} number={i + 1} />
                <StoryStop situationId={stop.situation} />
                <Side situationId={stop.situation} />
                <NapPlace situationId={stop.situation} />
              </>
            ) : (
              <span className="later" data-wood="pale">
                <span className="number">{i + 1}</span>
                <span>
                  <T {...stop.title} />
                </span>
                <span className={i === firstLater ? 'when' : 'when sr-only'}>
                  <T en="Coming later" tr="Daha sonra" />
                </span>
              </span>
            )}
          </li>
        ))}
      </ol>
    </section>
  );
}

/** Everything there is to play, as a list: for those who would rather not walk, or cannot. */
export default function Places() {
  const listening = useOverhear((s) => s.now);
  const calling = useCalls((s) => s.now);
  const isVisiting = useVisit();
  const handover = useHandover();
  if (listening) return <Overhear now={listening} inMenu />;
  if (calling) return <Call now={calling} inMenu />;
  if (isVisiting) return <Visit />;
  if (handover) return <Handover fetched={handover} inMenu />;
  return (
    <>
      <Neighbours />
      <PromiseList />
      {roadmap.tracks.map((track) => (
        <Track key={track.id} {...track} />
      ))}
      <HidingPlaces />
      <PhonePlace />
      <Saves />
    </>
  );
}
