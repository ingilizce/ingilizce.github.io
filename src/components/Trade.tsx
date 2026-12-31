import '../styles/ask.css';
import '../styles/trade.css';
import { useEffect, useRef } from 'react';
import type { Bilingual } from '../game/schema';
import { BACK, findTrade, giftsOf, lastHeadline, notesOf, tradeEvent, tradeOptions, tradeStory, truthsOf } from '../game/trade';
import type { Feedback, Trade as State, TradeOutcome } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu } from '../stores/menu';
import Icon from './Icon';
import { LevelAfter } from './Level';
import { Next, TRAP } from './Meeting';
import Other from './Other';
import { Phrases } from './Story';
import Sheet from './Sheet';
import { Flip, T } from './text';
import { useGuard } from './useGuard';

/** The scene that is chosen, or null in every other mode. */
const useScene = () => useGame((s) => (s.mode === 'trade' ? findTrade(s.situation?.id) : null));
/** How this scene ended last time, however long ago. */
const useLastEnding = (situationId: string): Bilingual | null =>
  useGame((s) => {
    const scene = findTrade(situationId);
    return scene && lastHeadline(scene, s.progress.diary[tradeEvent(scene)]?.last);
  });
const useCast = () => useGame((s) => s.situation!.cast);

/** The title over the picture: the name of the scene, and at the end what came of it. Null in every other mode. */
export function useTradeTitle(): Bilingual | null {
  const scene = useScene();
  const trade = useGame((s) => (s.screen === 'result' ? s.trade : null));
  return scene && (trade ? tradeStory(trade).headline : scene.title);
}

/** In "Places", under the stop of its situation. */
export function TradeStop({ situationId }: { situationId: string }) {
  const scene = findTrade(situationId);
  const last = useLastEnding(situationId);
  const open = () => {
    useGame.getState().openBriefing(situationId, 'trade');
    // From one briefing to another the screen stays the same, so the menu would stay open.
    useMenu.getState().close();
  };
  if (!scene) return null;
  return (
    <button type="button" className="ready ready--trade" data-wood="teal" onClick={open}>
      <span className="number" />
      <span className="ready-title">
        <T en={`Hidden interests: ${scene.title.en}`} tr={`Asıl mesele: ${scene.title.tr}`} />
      </span>
      <span className="count">
        {last ? (
          <>
            <T en="Last time:" tr="Son sefer:" /> <T {...last} />
          </>
        ) : (
          <T {...scene.teaser} />
        )}
      </span>
    </button>
  );
}

export function TradeBriefing() {
  const scene = useScene()!;
  const last = useLastEnding(scene.situation);
  const { start, openBriefing } = useGame.getState();
  const button = useRef<HTMLButtonElement>(null);
  const isReady = useGuard();
  useEffect(() => button.current?.focus({ preventScroll: true }), []);
  return (
    <Sheet
      className="briefing"
      actions={
        <div className="actions">
          <button ref={button} type="button" className="primary" onClick={() => isReady() && start()}>
            <T en="Start" tr="Başla" />
          </button>
          <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(scene.situation)}>
            <T en="Practise the phrases first" tr="Önce kalıpları çalış" />
          </button>
        </div>
      }
    >
      <Flip text={scene.brief} />
      <div className="goal">
        <h2>
          <T en="Your part" tr="Senin rolün" />
        </h2>
        <Flip text={scene.goal} />
        <p className="trade-how">
          <T
            en="In each turn you ask, offer something or close. Take your time, there is no clock. But empty words cost them patience, and you can see it in their faces."
            tr="Her turda ya sorar ya bir şey teklif eder ya da konuyu kapatırsın. Acele etme, süre yok. Ama boş laf sabırlarını tüketir, bunu yüzlerinden görürsün."
          />
        </p>
        {last && (
          <p className="last-time">
            <T en="Last time:" tr="Son sefer:" /> <T {...last} />
          </p>
        )}
        <Other to="floor" situationId={scene.situation} />
      </div>
    </Sheet>
  );
}

const questionOf = ({ step, agreed }: State, name: string): Bilingual =>
  ({
    hear: { en: 'That was the first no. Now the second one.', tr: 'Bu birinci hayırdı. Şimdi ikincisi.' },
    choose: { en: 'Your turn. What do you do?', tr: 'Sıra sende. Ne yaparsın?' },
    ask: { en: `How do you ask ${name}?`, tr: `${name} seni dinliyor. Nasıl sorarsın?` },
    offer: { en: `What do you offer ${name}?`, tr: `${name} seni dinliyor. Ne teklif edersin?` },
    word: { en: `How do you say it to ${name}?`, tr: `${name} seni dinliyor. Nasıl söylersin?` },
    push: { en: `${name} wants something from you. What do you say?`, tr: `${name} senden bir şey istiyor. Ne dersin?` },
    close: agreed.length > 0
      ? { en: 'You have an agreement. How do you close?', tr: 'Bir anlaşma var. Nasıl bağlarsın?' }
      : { en: 'No agreement today. How do you leave it?', tr: 'Bugün anlaşma yok. Konuyu nasıl kapatırsın?' },
  })[step];

/** What stands on a button that is not one of your lines. */
function labelOf(trade: State, id: string, nameOf: (who: string) => string): Bilingual {
  const { people, items } = notesOf(trade);
  if (id === BACK) return { en: 'Not this, go back', tr: 'Bu değil, geri dön' };
  if (id === 'other') return { en: 'Listen', tr: 'Dinle' };
  if (id === 'close') return trade.agreed.length > 0 ? { en: 'Close the deal', tr: 'Anlaşmayı bağla' } : { en: 'Leave it for today', tr: 'Bugünlük bırak' };
  const item = items.find((one) => one.id === id);
  if (trade.step === 'offer' && item) return item.name;
  const [kind, who] = [id.slice(0, id.indexOf('-')), id.slice(id.indexOf('-') + 1)];
  const name = nameOf(who);
  if (kind === 'offer') return { en: `Offer ${name} something`, tr: `${name}: bir şey teklif et` };
  return people.find((one) => one.who === who)!.learned.length > 0
    ? { en: `Ask ${name} one more thing`, tr: `${name}: bir şey daha sor` }
    : { en: `Ask ${name} for the reason`, tr: `${name}: nedenini sor` };
}

const STATE: Record<'agreed' | 'left', Bilingual> = {
  agreed: { en: 'has said yes', tr: 'evet dedi' },
  left: { en: 'has had enough', tr: 'artık konuşmak istemiyor' },
};

/** What they said, what you know, and what you still have. It stays in sight, because the picture shows only the last exchange. */
function Notes({ trade, isChoosing = false }: { trade: State; isChoosing?: boolean }) {
  const cast = useCast();
  // Small screens leave out what does not matter while you speak to one of them.
  const partner = isChoosing && (trade.step === 'ask' || trade.step === 'offer' || trade.step === 'word') ? trade.who : null;
  const { people, items } = notesOf(trade);
  return (
    <ul className="notes trade-notes">
      {people.map(({ who, position, learned, state }) => {
        const { name, seat } = cast.find((member) => member.id === who)!;
        return (
          <li key={who} data-seat={seat} data-aside={partner && partner !== who ? true : undefined}>
            <b>{name}:</b>
            <div>
              <div className={learned.length > 0 ? 'was' : undefined}>
                <Flip text={position} />
              </div>
              {learned.map((note) => (
                <div key={note.en} className="learned">
                  <Icon name="right" />
                  <Flip text={note} />
                </div>
              ))}
              {state && (
                <p className="notes-state">
                  <T {...STATE[state]} />
                </p>
              )}
            </div>
          </li>
        );
      })}
      <li data-aside={partner ? true : undefined}>
        <b>
          <T en="You have:" tr="Elindekiler:" />
        </b>
        <ul className="holdings">
          {items.map(({ id, name, gone }) => (
            <li key={id} data-gone={gone ? true : undefined}>
              {gone ? (
                <>
                  <s>
                    <T {...name} />
                  </s>{' '}
                  {gone.how === 'deal' ? <T en="(for a yes)" tr="(bir evet karşılığında)" /> : <T en="(given away)" tr="(karşılıksız verdin)" />}
                </>
              ) : (
                <T {...name} />
              )}
            </li>
          ))}
        </ul>
      </li>
    </ul>
  );
}

function Choices({ trade }: { trade: State }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const cast = useCast();
  const choose = useGame((s) => s.choose);
  const isReady = useGuard();
  const nameOf = (who: string | null) => cast.find((member) => member.id === who)?.name ?? '';
  // Every new choice starts here for keyboards and screen readers.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="question">
        <T {...questionOf(trade, nameOf(trade.who))} />
      </h2>
      <Notes trade={trade} isChoosing />
      <ol className={trade.step === 'choose' || trade.step === 'offer' ? 'choices choices--short' : 'choices'}>
        {tradeOptions(trade).map(({ id, text }, i) => (
          <li key={id}>
            <button type="button" className={id === BACK ? 'choice choice--away' : 'choice'} data-back={id === BACK ? '' : undefined} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && choose(id)}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              {text ? <span lang="en">{text}</span> : <T {...labelOf(trade, id, nameOf)} />}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

const VERDICT: Record<Exclude<TradeOutcome, 'mistake'>, { icon: 'right' | 'almost'; text: Bilingual }> = {
  hinted: { icon: 'right', text: { en: 'A reason, but maybe not the whole one', tr: 'Bir neden, ama belki hepsi bu değil' } },
  opened: { icon: 'right', text: { en: 'So that is behind it', tr: 'Demek arkasında bu varmış' } },
  yes: { icon: 'right', text: { en: 'That is a yes', tr: 'İşte bir evet' } },
  early: { icon: 'almost', text: { en: 'Well said, but a blind offer', tr: 'Güzel söyledin ama körlemesine bir teklif' } },
  no: { icon: 'almost', text: { en: 'Well said, but not what helps here', tr: 'Güzel söyledin ama işe yarayan bu değil' } },
  gift: { icon: 'almost', text: { en: 'A thank you, and nothing else', tr: 'Bir teşekkür, o kadar' } },
  refused: { icon: 'right', text: { en: 'A no that keeps the door open', tr: 'Kapıyı açık bırakan bir hayır' } },
  'gave-in': { icon: 'almost', text: { en: 'You paid for a “maybe”', tr: 'Bir “belki”ye bedel ödedin' } },
  closed: { icon: 'right', text: { en: 'Clear for everybody', tr: 'Herkes için net' } },
  parted: { icon: 'right', text: { en: 'The door stays open', tr: 'Kapı açık kaldı' } },
  overpaid: { icon: 'almost', text: { en: 'Nobody had asked for that', tr: 'Bunu isteyen yoktu' } },
};

function Outcome({ trade, feedback }: { trade: State; feedback: Feedback }) {
  const { kind, trap, needed } = trade.outcome!;
  const { icon, text } = kind === 'mistake' ? { icon: 'wrong' as const, text: TRAP[trap!] } : VERDICT[kind];
  return (
    <Sheet
      className="outcome"
      actions={
        <div className="actions">
          <Next about="why" />
        </div>
      }
    >
      <div id="why" className="why">
        <h2 className="verdict">
          <Icon name={icon} />
          <T {...text} />
        </h2>
        <Flip text={feedback.why} />
      </div>
        {needed && (
          <div className="phrase">
            <p>
              <T en="This would have worked:" tr="Şu işe yarardı:" />
            </p>
            <p className="phrase-text" lang="en">
              {needed}
            </p>
          </div>
        )}
        <Notes trade={trade} />
    </Sheet>
  );
}

/** Your side of the negotiation: ask, offer, answer or close. */
export default function Trade({ trade }: { trade: State }) {
  const feedback = useGame((s) => s.feedback);
  const choose = useGame((s) => s.choose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen()) return;
      // A held Enter would answer and move on in one go.
      if (e.key === 'Enter' && e.repeat) e.preventDefault();
      if (feedback || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = tradeOptions(trade)[Number(e.key) - 1];
      if (option) choose(option.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [trade, feedback, choose]);

  if (feedback) return <Outcome trade={trade} feedback={feedback} />;
  return (
    <div className="task">
      <Choices key={`${trade.beat}-${trade.step}`} trade={trade} />
    </div>
  );
}

/** What was behind each no, and the question that shows it. */
function Truths({ trade }: { trade: State }) {
  const cast = useCast();
  const gifts = giftsOf(trade);
  return (
    <>
      <h2 className="truths">
        <T en="What they really wanted" tr="Aslında ne istiyorlardı?" />
      </h2>
        {truthsOf(trade).map(({ who, truth, fate, isAgreed, questions }) => {
          const { name, seat } = cast.find((member) => member.id === who)!;
          return (
            <div key={who} className="truth" data-seat={seat}>
              <h3>
                {isAgreed && <Icon name="right" />}
                {name}
              </h3>
              <Flip text={{ en: `${truth.en} ${fate.en}`, tr: `${truth.tr} ${fate.tr}` }} />
              {questions.map(({ text, isAsked }) => (
                <p key={text}>
                  {isAsked ? <T en="You asked:" tr="Şunu sordun:" /> : <T en="This question would have shown it:" tr="Şu soru bunu ortaya çıkarırdı:" />}{' '}
                  <b lang="en">{text}</b>
                </p>
              ))}
            </div>
          );
        })}
      {gifts.length > 0 && (
        <div className="gifts">
          <h3>
            <T en="Given away for nothing" tr="Karşılıksız verdiklerin" />
          </h3>
          <ul>
            {gifts.map(({ id, name }) => (
              <li key={id}>
                <T {...name} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

export function TradeResult() {
  const scene = useScene()!;
  const trade = useGame((s) => s.trade!);
  const missed = useGame((s) => s.missed);
  const { start, openBriefing } = useGame.getState();
  const isReady = useGuard();
  const words = useRef<HTMLDivElement>(null);
  useEffect(() => words.current?.focus({ preventScroll: true }), []);
  return (
    <Sheet
      className="result"
      actions={
        <div className="actions">
          <button type="button" className="primary" onClick={() => isReady() && start()}>
            <T en="Try another way" tr="Başka türlü dene" />
          </button>
          <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(scene.situation)}>
            <T en="Practise the phrases" tr="Kalıpları çalış" />
          </button>
        </div>
      }
    >
      <div ref={words} tabIndex={-1} className="story">
        <Flip text={tradeStory(trade).story} />
      </div>
      <LevelAfter />
      <Truths trade={trade} />
      <Phrases title={{ en: 'Practise again', tr: 'Bir daha çalış' }} ids={missed} />
      <Phrases title={{ en: 'You used these well', tr: 'Bunları yerinde kullandın' }} ids={trade.used.filter((id) => !missed.includes(id))} />
    </Sheet>
  );
}
