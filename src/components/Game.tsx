import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { dream } from '../game/dream';
import { heardIn } from '../game/floor';
import { roundCount } from '../game/story';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useName } from '../stores/name';
import { useWorld } from '../stores/world';
import Backdrop from './Backdrop';
import Briefing from './Briefing';
import Cast from './Cast';
import { DreamResult, useIsDream } from './Dream';
import Floor, { FloorBriefing, FloorResult, useFloorTitle } from './Floor';
import Forest from './Forest';
import Icon from './Icon';
import Loading from './Loading';
import Menu from './Menu';
import Meeting, { Announcer, Goal, Subtitles } from './Meeting';
import Pad from './Pad';
import Result, { HEADLINE } from './Result';
import { OnTable, StoryBriefing, StoryResult, useStoryTitle } from './Story';
import { T, Turkish } from './text';
import Trade, { TradeBriefing, TradeResult, useTradeTitle } from './Trade';
import { restingScroll, useRestingScroll } from './useRestingScroll';
import { useFit } from './useFit';
import { useFullscreen } from './useFullscreen';
import { useBackground } from './useBackground';
import { useSaved } from './useSaved';
import { useSpeech } from './useSpeech';

/** The browser's Back button leaves the meeting, not the site. */
function useBackButton(isAway: boolean) {
  const openMap = useGame((s) => s.openMap);
  useEffect(() => {
    if (isAway && !history.state?.isAway) history.pushState({ isAway: true }, '');
    if (!isAway && history.state?.isAway) history.back();
  }, [isAway]);
  useEffect(() => {
    window.addEventListener('popstate', openMap);
    return () => window.removeEventListener('popstate', openMap);
  }, [openMap]);
}

/** The sheet of paper in the lower half. All of it can be seen at once. */
function Panel({ children }: { children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useFit(box);
  return (
    <div ref={box} className="panel">
      {children}
    </div>
  );
}

export default function Game() {
  const screen = useGame((s) => s.screen);
  const situation = useGame((s) => s.situation);
  const isDream = useIsDream();
  const round = useGame((s) => (s.screen === 'meeting' ? s.rounds[s.index] : undefined));
  const index = useGame((s) => s.index);
  const count = useGame(roundCount);
  const floor = useGame((s) => (s.screen === 'meeting' ? s.floor : null));
  const trade = useGame((s) => (s.screen === 'meeting' ? s.trade : null));
  const said = trade ? trade.heard : floor ? heardIn(floor) : round;
  const storyTitle = useStoryTitle();
  const floorTitle = useFloorTitle();
  const tradeTitle = useTradeTitle();
  const ending = useGame((s) => s.ending);
  const { hydrate, openMap, repeat } = useGame.getState();
  const speech = useSpeech();
  const background = useBackground(speech.muted);
  /** One button for everything that can be heard. */
  const sound = { ...speech, available: speech.available || background.available };
  const fullscreen = useFullscreen();
  useRestingScroll();
  /** The forest draws the bar and the menu in wood. Without it, or before, they are plain. */
  const isWooden = useWorld((s) => s.isReady && !s.hasFailed);
  const isDrawn = useWorld((s) => s.isReady || s.hasFailed);
  const [isSkipped, setIsSkipped] = useState(false);
  const isLoading = !isDrawn && !isSkipped;
  const [turkish, setTurkish] = useSaved('ingilizce.turkish');

  useEffect(() => {
    const read = () => {
      hydrate();
      useName.getState().hydrate();
    };
    read();
    // Another tab has saved: carry on from there, or the next answer here would undo it.
    window.addEventListener('storage', read);
    return () => window.removeEventListener('storage', read);
  }, [hydrate]);
  useBackButton(screen !== 'map');
  // A new shot starts at the top. (scrollTo returns a promise in new browsers, so no short arrow here.)
  useLayoutEffect(() => {
    window.scrollTo(0, restingScroll());
  }, [screen, round?.id, floor?.line, floor?.step === 'point', trade?.beat]);

  const isMap = screen === 'map' || !situation;
  // After a meeting you are back on your feet, not on the title page.
  useEffect(() => {
    if (!isMap) useWorld.getState().enter();
  }, [isMap]);
  const shot = round?.id ?? (floor ? `floor-${floor.line}-${floor.step === 'point'}` : trade ? `trade-${trade.beat}` : screen);

  return (
    <Turkish value={turkish}>
      <div className={`page ${isMap ? 'page--forest' : 'page--set'} ${isWooden ? 'page--wooden' : ''} ${isDream ? 'page--dream' : ''}`}>
        <Backdrop />
        <Loading isOver={!isLoading} onSkip={() => setIsSkipped(true)} />
        <header className="bar" inert={isLoading}>
          {isMap ? (
            <p className="brand" data-wood="dark" lang="tr">
              Pragmatik İngilizce
            </p>
          ) : (
            <button type="button" className="tool" data-wood="light" data-back={screen === 'meeting' ? undefined : ''} onClick={openMap}>
              <Icon name="back" />
              <span className="tool-name">
                {isDream ? <T en="Wake up" tr="Uyan" /> : screen === 'meeting' ? <T en="Leave" tr="Çık" /> : <T en="Forest" tr="Orman" />}
              </span>
            </button>
          )}
          {round && (
            <div className="rounds" data-wood="dark">
              <span className="sr-only">
                Round {index + 1} {storyTitle ? '' : `of ${count}`}
              </span>
              {Array.from({ length: count }, (_, i) => (
                <span key={i} className="tick" data-state={i < index ? 'done' : i === index ? 'now' : undefined} />
              ))}
            </div>
          )}
          <div className="tools">
            <button type="button" className="tool" data-wood={turkish ? 'teal' : 'light'} aria-pressed={turkish} onClick={() => setTurkish(!turkish)}>
              <span lang="tr">Türkçe</span>
            </button>
            {sound.available && (
              <button
                type="button"
                className="tool"
                data-wood="slice"
                aria-label="Sound"
                aria-pressed={!speech.muted}
                onClick={() => speech.setMuted(!speech.muted)}
              >
                <Icon name={speech.muted ? 'muted' : 'sound'} />
              </button>
            )}
            <button type="button" className="tool" data-wood="slice" aria-haspopup="dialog" onClick={() => useMenu.getState().open()}>
              <Icon name="menu" />
              <span className="sr-only">
                <T en="Menu" tr="Menü" />
              </span>
            </button>
          </div>
        </header>

        {isMap ? (
          <Forest isWaiting={isLoading} />
        ) : (
          <main className="set">
            <div className="stage">
              {said ? (
                <>
                  {speech.available && !speech.muted && (
                    <button type="button" className="replay" data-wood="slice" aria-label="Play the line again" onClick={repeat}>
                      <Icon name="repeat" />
                    </button>
                  )}
                  <Goal />
                  <Subtitles key={shot} round={said} />
                </>
              ) : (
                <h1 className="subtitles subtitles--title">
                  <span className="line">
                    <T {...(storyTitle ?? floorTitle ?? tradeTitle ?? (screen === 'result' && ending ? (isDream ? dream.headlines : HEADLINE)[ending] : (isDream ? dream : situation).title))} />
                  </span>
                </h1>
              )}
            </div>
            <Cast show={screen === 'briefing' ? 'role' : 'mood'} />
            <OnTable />
            <Panel key={shot}>
              {round ? (
                <Meeting round={round} />
              ) : floor ? (
                <Floor floor={floor} />
              ) : trade ? (
                <Trade trade={trade} />
              ) : tradeTitle ? (
                screen === 'briefing' ? <TradeBriefing /> : <TradeResult />
              ) : floorTitle ? (
                screen === 'briefing' ? <FloorBriefing /> : <FloorResult />
              ) : storyTitle ? (
                screen === 'briefing' ? <StoryBriefing /> : <StoryResult />
              ) : screen === 'briefing' ? (
                <Briefing />
              ) : isDream ? (
                <DreamResult />
              ) : (
                <Result />
              )}
            </Panel>
            <Announcer />
          </main>
        )}
        {!isLoading && <Menu sound={sound} background={background} fullscreen={fullscreen} turkish={turkish} setTurkish={setTurkish} />}
        <Pad />
      </div>
    </Turkish>
  );
}
