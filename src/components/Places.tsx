import { findSituation, roadmap } from '../game/content';
import { KNOWN } from '../game/practice';
import { isTradeNext } from '../game/trade';
import type { Bilingual, Roadmap } from '../game/schema';
import type { Ending } from '../game/types';
import { useCalls } from '../stores/calls';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useOverhear } from '../stores/overhear';
import { usePromises } from '../stores/promises';
import Call, { PhonePlace } from './Call';
import { NapPlace } from './Dream';
import { FloorStop } from './Floor';
import Neighbours, { Visit, leaveVisit, useVisit } from './Neighbours';
import Overhear, { HidingPlaces } from './Overhear';
import { Handover, PromiseList, useHandover } from './Promises';
import Saves from './Saves';
import { MenuBody, Sections } from './Sections';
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

const stops = roadmap.tracks.flatMap((track) => track.stops);
const ready = stops.filter((stop) => stop.situation);

/** What there is to play, and on a page of its own what will come later. */
function Conversations() {
  return (
    <>
      {ready.map((stop) => (
        <section key={stop.id} className="stop">
          <ReadyStop stop={stop} number={numberOf(stop)} />
          <StoryStop situationId={stop.situation!} />
          <Side situationId={stop.situation!} />
          <NapPlace situationId={stop.situation!} />
        </section>
      ))}
      {roadmap.tracks.map(({ id, title, stops }, i) => (
        <section key={id} className="later-track">
          <h3 data-wood="dark" data-new-page={i === 0 ? '' : undefined}>
            <T {...title} />
          </h3>
          <ol>
            {stops
              .filter((stop) => !stop.situation)
              .map((stop, j) => (
                <li key={stop.id} className="later" data-wood="pale">
                  <span className="number">{numberOf(stop)}</span>
                  <span>
                    <T {...stop.title} />
                  </span>
                  <span className={j === 0 ? 'when' : 'when sr-only'}>
                    <T en="Coming later" tr="Daha sonra" />
                  </span>
                </li>
              ))}
          </ol>
        </section>
      ))}
    </>
  );
}

/** Its place in its track, as on a map. */
function numberOf(stop: Stop) {
  return roadmap.tracks.find((track) => track.stops.includes(stop))!.stops.indexOf(stop) + 1;
}

/** Everything there is to play, as a list: for those who would rather not walk, or cannot. */
export default function Places() {
  const listening = useOverhear((s) => s.now);
  const calling = useCalls((s) => s.now);
  const isVisiting = useVisit();
  const handover = useHandover();
  const leave = () => {
    useOverhear.getState().leave();
    useCalls.getState().leave();
    usePromises.getState().leave();
    leaveVisit();
  };
  const card = listening ? (
    <Overhear now={listening} inMenu />
  ) : calling ? (
    <Call now={calling} inMenu />
  ) : isVisiting ? (
    <Visit />
  ) : handover ? (
    <Handover fetched={handover} inMenu />
  ) : null;
  return (
    <MenuBody card={card} onBack={leave}>
      <Sections
        sections={[
          { id: 'talks', icon: 'talk', title: { en: 'Conversations', tr: 'Konuşmalar' }, content: <Conversations /> },
          {
            id: 'neighbours',
            icon: 'home',
            title: { en: 'Neighbours', tr: 'Komşular' },
            content: (
              <>
                <Neighbours />
                <PromiseList />
              </>
            ),
          },
          {
            id: 'listening',
            icon: 'ear',
            title: { en: 'Listen', tr: 'Dinle' },
            content: (
              <>
                <HidingPlaces />
                <PhonePlace />
              </>
            ),
          },
          { id: 'saves', icon: 'save', title: { en: 'Your progress', tr: 'İlerlemen' }, content: <Saves /> },
        ]}
      />
    </MenuBody>
  );
}
