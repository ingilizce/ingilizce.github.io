import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { MEETING, helloLine, stick, tableSituation, useWorld } from '../stores/world';
import { PHONE } from '../game/calls';
import { folk } from '../game/content';
import { findSpot } from '../game/overhear';
import { useCalls } from '../stores/calls';
import { isFor, isOpen, useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { isForHere, isTalking, useMessages } from '../stores/messages';
import { useName } from '../stores/name';
import { useOverhear } from '../stores/overhear';
import { isGift, isHandover, usePromises } from '../stores/promises';
import { useStroll } from '../stores/stroll';
import { useWords } from '../stores/words';
import Call from './Call';
import Errand, { Carried, GiveTo, JoinToo } from './Errand';
import { WalkKeys } from './Help';
import Found from './Found';
import Icon from './Icon';
import Message, { CarriedMessage, PassTo } from './Messages';
import NameTag from './NameTag';
import Overhear from './Overhear';
import Practice from './Practice';
import { CarriedPromise, FetchToo, GivePromised, Handover } from './Promises';
import Stroll from './Stroll';
import { Flip, T } from './text';
import { Rack } from './Words';

/** The title over the forest, before you walk in. */
function Opening({ onPlaces }: { onPlaces: () => void }) {
  const { enter } = useWorld.getState();
  const hasFailed = useWorld((s) => s.hasFailed);
  const openBriefing = useGame((s) => s.openBriefing);
  /** Where you were going when we asked for your name. */
  const [goal, setGoal] = useState<'forest' | 'meeting' | null>(null);
  const go = (to: 'forest' | 'meeting') => (to === 'forest' ? enter() : openBriefing(tableSituation.id));
  const start = (to: 'forest' | 'meeting') => (useName.getState().isAsked ? go(to) : setGoal(to));
  if (goal) return <NameTag onDone={() => go(goal)} />;
  return (
    <div className="opening">
      <h1>
        <span>Practise hard conversations in English.</span>
        <span className="in-turkish" lang="tr">
          Zor konuşmaların provasını İngilizce yap.
        </span>
      </h1>
      <p>
        <T
          en="You are a rabbit with a job and a tie. Walk through the forest, find your colleagues, and say what you think without losing them."
          tr="İşi gücü olan, kravatlı bir tavşansın. Ormanda dolaş, iş arkadaşlarını bul ve ne düşündüğünü onları küstürmeden söyle."
        />
      </p>
      <div className="opening-actions">
        {!hasFailed && (
          <button type="button" className="primary" onClick={() => start('forest')}>
            <T en="Enter the forest" tr="Ormana gir" />
          </button>
        )}
        <button
          type="button"
          className={hasFailed ? 'primary' : 'primary primary--quiet'}
          onClick={() => start('meeting')}
        >
          <T en="Go straight to the meeting" tr="Doğrudan toplantıya geç" />
        </button>
        <button type="button" className="plain" onClick={onPlaces}>
          <T en="All places and your progress" tr="Bütün yerler ve ilerlemen" />
        </button>
      </div>
      <p className="small">
        <T en="A meeting takes about 5 minutes. Free, no account." tr="Bir toplantı yaklaşık 5 dakika. Ücretsiz, üyelik yok." />
      </p>
    </div>
  );
}

/** How far the knob goes, as a share of the width of the stick. */
const REACH = 0.39;

/** For thumbs: push it the way you want to go. */
function Stick() {
  const knob = useRef<HTMLSpanElement>(null);
  const pointer = useRef<number | null>(null);
  const set = (x: number, y: number, reach = 1) => {
    const far = Math.max(1, Math.hypot(x, y) / reach);
    stick.x = x / far / reach;
    stick.y = -y / far / reach;
    knob.current!.style.transform = `translate(${x / far}px, ${y / far}px)`;
  };
  const move = (e: PointerEvent<HTMLDivElement>) => {
    if (pointer.current !== e.pointerId) return;
    const box = e.currentTarget.getBoundingClientRect();
    set(e.clientX - box.left - box.width / 2, e.clientY - box.top - box.height / 2, box.width * REACH);
  };
  const release = () => {
    pointer.current = null;
    set(0, 0);
  };
  useEffect(
    () => () => {
      stick.x = stick.y = 0;
    },
    [],
  );
  return (
    <div
      className="stick"
      aria-hidden="true"
      onPointerDown={(e) => {
        pointer.current = e.pointerId;
        stick.rests = false;
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={move}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <span ref={knob} />
    </div>
  );
}

/** Shown until you have found your feet. */
function Hint() {
  const [isShown, setIsShown] = useState(true);
  const near = useWorld((s) => s.near);
  useEffect(() => {
    if (near) setIsShown(false);
  }, [near]);
  if (!isShown) return null;
  return (
    <p className="walk-hint">
      <WalkKeys />{' '}
      <T en="Your meeting is under the golden light." tr="Toplantın altın ışığın altında." />{' '}
      <T en="Glowing leaves carry useful words." tr="Parlayan yapraklarda işe yarar kelimeler var." />
    </p>
  );
}

/** What you can do where you stand. */
function Walk() {
  const near = useWorld((s) => s.near);
  const talk = useWorld((s) => s.talk);
  const { act, practise } = useWorld.getState();
  const find = useWords((s) => s.find);
  // With the menu open, its own page shows these.
  const practice = useWords((s) => (s.practice?.who === near ? s.practice : null));
  const listening = useOverhear((s) => (s.now?.spot ? s.now : null));
  const calling = useCalls((s) => (s.now?.isThere ? s.now : null));
  const isMenuOpen = useMenu((s) => s.page !== null);
  const hasWords = useGame((s) => Object.keys(s.progress.keywords).length > 0);
  const one = folk.find(({ id }) => id === near);
  const said = helloLine(talk);
  const errand = useErrands((s) => s.errand);
  const promised = usePromises((s) => s.fetched);
  const message = useMessages((s) => s.message);
  const strolling = useStroll((s) => (s.now?.isThere ? s.now : null));
  const isAsking = isOpen(errand) || isHandover(promised) || isTalking(message) || !!strolling;
  const isDelivery = isFor(errand, near);
  const isPromised = isGift(promised, near);
  const isAwaited = isForHere(message, near);
  return (
    <>
      <div className="walk">
        <div aria-live="polite" className="speech">
          {find && !isMenuOpen && <Found find={find} />}
          {listening && !isMenuOpen && <Overhear now={listening} />}
          {calling && !isMenuOpen && <Call now={calling} />}
          {!find && practice && !isMenuOpen && <Practice practice={practice} />}
          {!find && !practice && isOpen(errand) && !isMenuOpen && <Errand errand={errand} />}
          {!find && !practice && strolling && !isMenuOpen && <Stroll now={strolling} />}
          {!find && !practice && isHandover(promised) && !isMenuOpen && <Handover fetched={promised} />}
          {!find && !practice && isTalking(message) && !isMenuOpen && <Message message={message} />}
          {!find && !practice && !isAsking && said && one && (
            <div key={talk!.line} className="bubble">
              <p className="who">
                <strong>{one.name}</strong>{' '}
                <span>
                  <T {...one.role} />
                </span>
              </p>
              <Flip text={said.line} />
            </div>
          )}
        </div>
        {!near && !find && !hasWords && <Hint />}
        {!find && !practice && (isDelivery || isPromised || isAwaited) && near === MEETING && <JoinToo />}
        {!find && !practice && !isAsking && !said && one && <FetchToo near={one.id} />}
        {!find && !practice && !isAsking && one && hasWords && (
          <button type="button" className="primary primary--quiet act act--second" onClick={practise}>
            <T en="Practise your words" tr="Kelimelerini çalış" />
            <kbd aria-hidden="true">P</kbd>
          </button>
        )}
        {near && !find && !practice && !listening && !calling && !isAsking && (
          <button type="button" className="primary act" data-back={said?.isLast ? '' : undefined} onClick={act}>
            {isDelivery ? (
              <GiveTo errand={errand!} />
            ) : isPromised ? (
              <GivePromised fetched={promised!} />
            ) : isAwaited ? (
              <PassTo message={message!} />
            ) : near === MEETING ? (
              <T en="Join the meeting" tr="Toplantıya katıl" />
            ) : findSpot(near) ? (
              <T en="Hide and listen" tr="Saklan ve dinle" />
            ) : near === PHONE ? (
              <T en="Pick up the tin can" tr="Teneke telefonu aç" />
            ) : !said ? (
              <T en={`Talk to ${one!.name}`} tr={`${one!.name} ile konuş`} />
            ) : said.isLast ? (
              <T en="Bye!" tr="Görüşürüz!" />
            ) : (
              <T en="Go on" tr="Devam et" />
            )}
            <kbd aria-hidden="true">E</kbd>
          </button>
        )}
      </div>
      <Stick />
    </>
  );
}

/** The forest between meetings: the title, then the walk, with the list of places always one step away. */
export default function Forest({ isWaiting }: { isWaiting: boolean }) {
  const mode = useWorld((s) => s.mode);
  const hasFailed = useWorld((s) => s.hasFailed);
  const openPlaces = () => useMenu.getState().open('places');
  const isWalking = mode === 'walking' && !hasFailed;
  return (
    <main className="forest" inert={isWaiting}>
      {isWalking ? <Walk /> : <Opening onPlaces={openPlaces} />}
      {isWalking && <Carried />}
      {isWalking && <CarriedPromise />}
      {isWalking && <CarriedMessage />}
      {isWalking && <Rack />}
      {isWalking && (
        <button type="button" className="places-button" data-wood="light" onClick={openPlaces}>
          <Icon name="map" />
          <T en="Places" tr="Yerler" />
        </button>
      )}
    </main>
  );
}
