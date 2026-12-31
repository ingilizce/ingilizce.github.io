import { useEffect, useRef, type ReactNode } from 'react';
import { people, personOf } from '../game/errands';
import { findRequest, hasAnswered, openPromises, openingOf, places, waysOf, type Knot, type State, type Way } from '../game/promises';
import type { Request } from '../game/promisesSchema';
import type { Bilingual } from '../game/schema';
import { useErrands } from '../stores/errands';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu } from '../stores/menu';
import { handoverLine, isGift, isHandover, thingFor, usePromises, wayOf, type Fetched, type Scene } from '../stores/promises';
import { useWords } from '../stores/words';
import { tableSituation, useWorld } from '../stores/world';
import Icon from './Icon';
import { Key } from './Pad';
import { Flip, T } from './text';
import { useGuard } from './useGuard';
import '../styles/promises.css';

const seatOf = (who: string) => tableSituation.cast.find(({ id }) => id === who)!.seat;

/** A piece of the rope in the forest: pulled tight, just looped, or without a knot. */
const ROPES = {
  tight: 'M1.5 12h6M16.5 12h6M7.5 12c0-5 9-5 9 0s-9 5-9 0M9 8.8l6 6.4M15 8.8l-6 6.4',
  loose: 'M1.5 9c5 0 8 1 11 4c3 3 3 8 0 8s-3-5 0-8c3-3 5-4 10-4',
  none: 'M1.5 10c6 4 15 4 21 0',
};
const ropeFor = (state: State) => (state === 'loose' ? 'loose' : state === 'firm' || state === 'moved' ? 'tight' : 'none');
const Rope = ({ state }: { state: State }) => (
  <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
    <path d={ROPES[ropeFor(state)]} />
  </svg>
);

/** How much you have promised, or what has become of it. */
const VERDICT: Record<State, Bilingual> = {
  firm: { en: 'A tight knot: you gave your word', tr: 'Sıkı bir düğüm: söz verdin' },
  loose: { en: 'A loose knot: you will try', tr: 'Gevşek bir düğüm: deneyeceksin' },
  declined: { en: 'No knot: a polite no', tr: 'Düğüm yok: kibar bir hayır' },
  moved: { en: 'A new day, and a tight knot', tr: 'Yeni bir gün, sıkı bir düğüm' },
  broken: { en: 'The knot has come undone', tr: 'Düğüm kendiliğinden çözüldü' },
  admitted: { en: 'You untied it yourself', tr: 'Düğümü kendin çözdün' },
  kept: { en: 'You kept your word', tr: 'Sözünü tuttun' },
  lapsed: { en: 'Long untied', tr: 'Çoktan çözülmüş' },
};
const TOO_TIGHT: Bilingual = { en: 'A tight knot, maybe tighter than you meant', tr: 'Sıkı bir düğüm, belki istediğinden de sıkı' };
const TOO_HARD: Bilingual = { en: 'No knot, but a hard no', tr: 'Düğüm yok ama sert bir hayır' };
const verdictOn = ({ id, leads }: Way) => (id !== 'trap' ? VERDICT[leads] : leads === 'firm' ? TOO_TIGHT : TOO_HARD);

const BEFORE: Record<Scene['kind'], (name: string) => Bilingual> = {
  ask: (name) => ({ en: `${name} stops you on the way out`, tr: `Çıkarken ${name} seni durduruyor` }),
  due: (name) => ({ en: `Before you start, ${name} has a question`, tr: `Başlamadan önce ${name} bir şey soracak` }),
  last: (name) => ({ en: `${name} is looking at the calendar`, tr: `${name} takvime bakıyor` }),
  lapsed: (name) => ({ en: `${name} is glad to see you`, tr: `${name} seni gördüğüne seviniyor` }),
  warm: (name) => ({ en: `${name} hasn't forgotten`, tr: `${name} unutmamış` }),
};

const whereIs = (from: string): Bilingual => ({ en: `${personOf(from).name} has it, ${people[from].where.en}.`, tr: `${places[from].locative}, ${people[from].where.tr}.` });
const Where = ({ from }: { from: string }) => <T {...whereIs(from)} />;
const giveTo = (who: string): Bilingual => ({ en: `Give it to ${personOf(who).name}`, tr: `${people[who].dative} ver` });

/** On the result and before a meeting: what a colleague wants from you, and what your words commit you to. */
export function PromiseScene() {
  const scene = usePromises((s) => s.scene);
  const fetched = usePromises((s) => s.fetched);
  const isInMenu = useMenu((s) => s.page !== null);
  // Brought from the menu, it is told there.
  if (fetched?.step === 'given' && !isInMenu) return <Brought id={fetched.id} />;
  return scene && <Matter key={`${scene.kind} ${scene.id}`} scene={scene} />;
}

export function Card({ who, title, children }: { who: string; title: Bilingual; children: ReactNode }) {
  return (
    <section className="promise" data-seat={seatOf(who)}>
      <h2 className="question">
        <T {...title} />
      </h2>
      {children}
    </section>
  );
}

export function Line({ who, text }: { who: string; text: Bilingual }) {
  return (
    <div className="promise-line">
      <strong>{personOf(who).name}:</strong> <Flip text={text} />
    </div>
  );
}

function Brought({ id }: { id: string }) {
  const { who, kept } = findRequest(id);
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => words.current?.focus({ preventScroll: true }), []);
  return (
    <Card who={who} title={VERDICT.kept}>
      <div ref={words} tabIndex={-1}>
        <Line who={who} text={kept.say} />
      </div>
    </Card>
  );
}

function Matter({ scene }: { scene: Scene }) {
  const { begin, answer, give } = usePromises.getState();
  const { id, kind, options } = scene;
  const { who, from } = findRequest(id);
  const { name } = personOf(who);
  const way = wayOf(scene);
  const ways = waysOf(scene);
  const hasIt = usePromises((s) => s.fetched?.id === id && s.fetched.step !== 'given');
  const isOpen = !way && ways.length > 0;
  const words = useRef<HTMLDivElement>(null);
  const outcome = useRef<HTMLDivElement>(null);
  const isReady = useGuard();

  useEffect(() => {
    begin();
    // The result has its own words first; before a meeting this comes first.
    if (kind !== 'ask') words.current?.focus({ preventScroll: true });
  }, []);
  // The pressed button is gone by then, so keyboards and screen readers go on from the words.
  useEffect(() => {
    if (way) outcome.current?.focus({ preventScroll: true });
  }, [way?.id]);

  useEffect(() => {
    if (!isOpen || hasIt) return;
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = options[Number(e.key) - 1];
      if (option) answer(option);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, hasIt, options, answer]);

  return (
    <Card who={who} title={BEFORE[kind](name)}>
      <div ref={words} tabIndex={-1}>
        <Line who={who} text={openingOf(scene)} />
      </div>
      {isOpen && hasIt && (
        <button type="button" className="primary" onClick={() => isReady() && give()}>
          <T {...giveTo(who)} />
        </button>
      )}
      {isOpen && !hasIt && (
        <>
          {kind === 'ask' && (
            <p>
              <T en={`How much do you want to promise ${name}?`} tr={`${people[who].dative} ne kadar söz vermek istiyorsun?`} />
            </p>
          )}
          <ol className="choices">
            {options.map((option, i) => (
              <li key={option}>
                <button type="button" className="choice" aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && answer(option)}>
                  <span className="number" aria-hidden="true">
                    {i + 1}
                  </span>
                  <span>{ways.find((one) => one.id === option)!.text}</span>
                </button>
              </li>
            ))}
          </ol>
          {kind !== 'ask' && (
            <p className="promise-note">
              <T en="You can also go and get it now." tr="İstersen gidip şimdi de getirebilirsin." /> <Where from={from} />
            </p>
          )}
        </>
      )}
      {way && (
        <div ref={outcome} tabIndex={-1} className="promise-outcome">
          <p className="promise-line">
            <strong>
              <T en="You:" tr="Sen:" />
            </strong>{' '}
            <span lang="en">{way.text}</span>
          </p>
          <Line who={who} text={way.reaction} />
          <div className="why">
            <h3 className="verdict">
              <Rope state={way.leads} />
              <T {...verdictOn(way)} />
            </h3>
            <Flip text={way.why} />
            {ropeFor(way.leads) !== 'none' && (
              <p className="promise-note">
                <Where from={from} /> <T en="Bring it to the big stump." tr="Oradan alıp büyük kütüğe götür." />
              </p>
            )}
          </div>
        </div>
      )}
    </Card>
  );
}

/** A neighbour hands you the thing, or a colleague gets it. In the menu each part is a plank. */
export function Handover({ fetched, inMenu = false }: { fetched: Fetched; inMenu?: boolean }) {
  // Each step starts fresh, also its guard against double taps.
  return <HandoverStep key={fetched.step} fetched={fetched} inMenu={inMenu} />;
}

function HandoverStep({ fetched, inMenu }: { fetched: Fetched; inMenu: boolean }) {
  const { give, leave } = usePromises.getState();
  const line = handoverLine(fetched);
  const { item, who } = findRequest(fetched.id);
  const isReady = useGuard();
  const heading = useRef<HTMLParagraphElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  if (!line) return null;
  const wood = (tone: string) => (inMenu ? tone : undefined);
  const isGiven = fetched.step === 'given';
  return (
    <div className="practice">
      <div className="bubble" data-wood={wood('light')}>
        <p ref={heading} tabIndex={-1} className="who">
          <strong>{personOf(line.who).name}</strong>{' '}
          <span>
            · <T {...(isGiven ? VERDICT.kept : item)} />
          </span>
        </p>
        <Flip text={line.say} />
      </div>
      <div className="practice-actions">
        {/* In the menu nobody has to walk. */}
        <button type="button" className="primary" data-wood={wood('teal')} onClick={() => isReady() && (inMenu && !isGiven ? give() : leave())}>
          {isGiven ? <T en="Go on" tr="Devam et" /> : inMenu ? <T {...giveTo(who)} /> : <T en="Take it along" tr="Yanına al" />}
        </button>
      </div>
    </div>
  );
}

/** The words of the button that hands it over at the table. */
export const GivePromised = ({ fetched }: { fetched: Fetched }) => <T {...giveTo(findRequest(fetched.id).who)} />;

const getIt = ({ from }: Request): Bilingual => ({ en: `Get it from ${personOf(from).name}`, tr: `${places[from].ablative} al` });

/** Beside a neighbour who has what you have promised to somebody. Talking to them stays the first thing to do. */
export function FetchToo({ near }: { near: string }) {
  // Both change what one can fetch here.
  useErrands((s) => s.errand);
  useErrands((s) => s.isFull);
  usePromises((s) => s.fetched);
  useGame((s) => s.progress);
  const thing = thingFor(near);
  const id = thing?.id;
  useEffect(() => {
    if (!id) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code !== 'KeyG' || isMenuOpen() || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      usePromises.getState().fetch(id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [id]);
  if (!thing) return null;
  return (
    <button type="button" className="primary primary--quiet act act--second" onClick={() => usePromises.getState().fetch(thing.id)}>
      <span>
        <T en="Get:" tr="Al:" /> <T {...thing.item} />
      </span>
      <Key name="G" />
    </button>
  );
}

/** What you have fetched and for whom, in sight while you walk: the same label as for an errand, and never both. */
export function CarriedPromise() {
  const fetched = usePromises((s) => s.fetched);
  const isHere = useWorld((s) => isGift(fetched, s.near));
  // On a phone, the card of a leaf needs the room.
  const isBusy = useWords((s) => !!s.find || !!s.practice);
  const one = fetched?.step === 'carried' && !isHere && !isBusy ? findRequest(fetched.id) : null;
  return (
    <div role="status" className="carried-place">
      {one && (
        <div className="carried">
          <p>
            <strong>
              <T {...one.item} />
            </strong>
            <span>
              <T en={`For ${personOf(one.who).name}`} tr={people[one.who].dative} />, <T {...people[one.who].where} />
            </span>
          </p>
          <button type="button" onClick={usePromises.getState().drop}>
            <Icon name="wrong" />
            <span className="sr-only">
              <T en="Put it back" tr="Geri bırak" />
            </span>
          </button>
        </div>
      )}
    </div>
  );
}

/** What changes hands in the menu, or null. */
export function useHandover(): Fetched | null {
  // What was going on in the forest is over, and so is this when the page closes.
  useEffect(() => {
    const { leave } = usePromises.getState();
    leave();
    return leave;
  }, []);
  return usePromises((s) => (isHandover(s.fetched) ? s.fetched : null));
}

const KNOTS: Record<Knot, Bilingual> = {
  firm: { en: 'A tight knot: you gave your word.', tr: 'Sıkı düğüm: söz verdin.' },
  loose: { en: 'A loose knot: you said you would try.', tr: 'Gevşek düğüm: denerim dedin.' },
  moved: { en: 'A tight knot: you gave a new day.', tr: 'Sıkı düğüm: yeni bir gün verdin.' },
};

/** The rope from the forest as a list. It appears with your first answer; before that there is nothing to tell. */
export function PromiseList() {
  const progress = useGame((s) => s.progress);
  const fetched = usePromises((s) => s.fetched);
  // An errand or a message
  const isBusy = useErrands((s) => !!s.errand || (s.isFull && !fetched));
  const { fetch, give, drop } = usePromises.getState();
  const open = openPromises(progress);
  if (open.length === 0 && !hasAnswered(progress)) return null;
  return (
    <section className="track promises">
      <h3 data-wood="dark">
        <T en="Your promises" tr="Verdiğin sözler" />
      </h3>
      {open.length === 0 && (
        <p className="promised" data-wood="pale">
          <T en="There is no knot on the rope. Nobody is waiting for you." tr="İpte hiç düğüm yok. Kimse senden bir şey beklemiyor." />
        </p>
      )}
      <ul>
        {open.map(({ request, knot }) => {
          const { id, who, from, item } = request;
          const hasIt = fetched?.id === id;
          return (
            <li key={id} className="promised" data-wood="pale">
              <Rope state={knot} />
              <p>
                <strong>
                  {personOf(who).name}: <T {...item} />
                </strong>
                <br />
                <T {...KNOTS[knot]} />{' '}
                {hasIt ? <T en="You have it with you." tr="Şu an yanında." /> : <Where from={from} />}{' '}
                {!hasIt && (isBusy || fetched) && <T en="Your hands are full right now." tr="Şu an ellerin dolu." />}
              </p>
              {hasIt ? (
                <>
                  <button type="button" className="plain" data-wood="teal" onClick={give}>
                    <T {...giveTo(who)} />
                  </button>
                  <button type="button" className="plain" data-wood="dark" onClick={drop}>
                    <T en="Put it back" tr="Geri bırak" />
                  </button>
                </>
              ) : (
                !isBusy &&
                !fetched && (
                  <button type="button" className="plain" data-wood="teal" onClick={() => fetch(id)}>
                    <T {...getIt(request)} />
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
