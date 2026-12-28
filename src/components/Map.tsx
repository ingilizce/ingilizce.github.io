import { findSituation, roadmap } from '../game/content';
import type { Bilingual, Roadmap } from '../game/schema';
import type { Ending } from '../game/types';
import { useGame } from '../stores/game';
import still from './still.webp';
import stillTall from './still-tall.webp';
import Saves from './Saves';
import { T } from './text';

type Stop = Roadmap['tracks'][number]['stops'][number];

/** From this box on, a phrase has been right on several different days. */
const KNOWN = 3;

const BEST: Record<Ending, Bilingual> = {
  great: { en: 'Best ending: they were with you.', tr: 'En iyi sonun: senden yanaydılar.' },
  okay: { en: 'Best ending: you got through it.', tr: 'En iyi sonun: idare ettin.' },
  bad: { en: 'Best ending so far: you lost the room.', tr: 'Şimdilik en iyi sonun: onları kaybettin.' },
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
  const openBriefing = useGame((s) => s.openBriefing);
  return (
    <button type="button" className="ready" onClick={() => openBriefing(stop.situation!)}>
      <span className="number">{number}</span>
      <span className="ready-title">
        <T {...stop.title} />
      </span>
      <Progress situationId={stop.situation!} />
    </button>
  );
}

function Track({ title, stops }: Roadmap['tracks'][number]) {
  const firstLater = stops.findIndex((stop) => !stop.situation);
  return (
    <section className="track">
      <h3>
        <T {...title} />
      </h3>
      <ol>
        {stops.map((stop, i) => (
          <li key={stop.id}>
            {stop.situation ? (
              <ReadyStop stop={stop} number={i + 1} />
            ) : (
              <span className="later">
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

const firstReady = roadmap.tracks.flatMap((track) => track.stops).find((stop) => stop.situation);

/** The opening page: a film frame that says what this is, and the shooting schedule. */
export default function Map() {
  const openBriefing = useGame((s) => s.openBriefing);
  return (
    <main className="map">
      <div className="opening">
        <div className="frame">
          <picture>
            <source srcSet={stillTall.src} media="(max-width: 600px)" />
            <img
              className="still"
              src={still.src}
              fetchPriority="high"
              alt="Three colleagues at a meeting table, looking at you."
            />
          </picture>
          <h1 className="subtitles">
            <span>
              <span className="line">Practise hard conversations in English.</span>
            </span>
            <span className="in-turkish" lang="tr">
              <span className="line">Zor konuşmaların provasını İngilizce yap.</span>
            </span>
          </h1>
        </div>
        <div className="pitch">
          <p>
            <T
              en="You are in a meeting with three colleagues. Choose what to say, and see how they take it."
              tr="Üç iş arkadaşınla toplantıdasın. Ne diyeceğini sen seç, nasıl karşıladıklarını gör."
            />
          </p>
          {firstReady && (
            <button type="button" className="primary" onClick={() => openBriefing(firstReady.situation!)}>
              <T en="Join the meeting" tr="Toplantıya gir" />
            </button>
          )}
          <p className="small">
            <T en="About 5 minutes. Free, no account." tr="Yaklaşık 5 dakika. Ücretsiz, üyelik yok." />
          </p>
        </div>
      </div>

      <div className="schedule">
        <h2>
          <T en="Shooting schedule" tr="Çekim programı" />
        </h2>
        {roadmap.tracks.map((track) => (
          <Track key={track.id} {...track} />
        ))}
        <Saves />
      </div>
    </main>
  );
}
