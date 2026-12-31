import '../styles/floor.css';
import { useEffect, useRef } from 'react';
import { entryOf, findFloor, floorEvent, floorOptions, headlineOf, isDear, momentsOf, neededPoint, tellFloor } from '../game/floor';
import type { Cue, FloorEnding } from '../game/floorSchema';
import type { Bilingual } from '../game/schema';
import type { Feedback, Floor as State } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen, useMenu } from '../stores/menu';
import Icon from './Icon';
import { LevelAfter } from './Level';
import { Next } from './Meeting';
import Other from './Other';
import { Phrases } from './Story';
import Sheet from './Sheet';
import { Flip, Say, T } from './text';
import { useGuard } from './useGuard';

/** The scene that is chosen, or null in every other mode. */
const useScene = () => useGame((s) => (s.mode === 'floor' ? findFloor(s.situation?.id) : null));
/** How this scene ended last time, however long ago. */
const useLastEnding = (situationId: string): Bilingual | null =>
  useGame((s) => {
    const scene = findFloor(situationId);
    return (scene && scene.endings[s.progress.diary[floorEvent(scene)]?.last as FloorEnding]?.headline) ?? null;
  });

/** The title over the picture: the name of the scene, and at the end what came of it. Null in every other mode. */
export function useFloorTitle(): Bilingual | null {
  const scene = useScene();
  const floor = useGame((s) => (s.screen === 'result' ? s.floor : null));
  return scene && (floor ? headlineOf(floor) : scene.title);
}

/** In "Places", under the stop of its situation. */
export function FloorStop({ situationId }: { situationId: string }) {
  const scene = findFloor(situationId);
  const last = useLastEnding(situationId);
  const open = () => {
    useGame.getState().openBriefing(situationId, 'floor');
    // From one briefing to another the screen stays the same, so the menu would stay open.
    useMenu.getState().close();
  };
  if (!scene) return null;
  return (
    <button type="button" className="ready ready--floor" data-wood="teal" onClick={open}>
      <span className="number" />
      <span className="ready-title">
        <T en={`Take the floor: ${scene.title.en}`} tr={`Söz al: ${scene.title.tr}`} />
      </span>
      <span className="count">
        {last ? (
          <>
            <T en="Last time:" tr="Son sefer:" /> <T {...last} />
          </>
        ) : (
          <T en="Nobody asks you here. Find the moment, and get in." tr="Burada sana soran yok. Doğru anı bul, söze gir." />
        )}
      </span>
    </button>
  );
}

export function FloorBriefing() {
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
        <p className="floor-how">
          <T
            en="After every line you keep listening or step in. Take your time, there is no clock."
            tr="Her sözden sonra ya dinlemeye devam eder ya söze girersin. Acele etme, süre yok."
          />
        </p>
        {last && (
          <p className="last-time">
            <T en="Last time:" tr="Son sefer:" /> <T {...last} />
          </p>
        )}
        <Other to="trade" situationId={scene.situation} />
      </div>
    </Sheet>
  );
}

const QUESTION: Record<State['step'], Bilingual> = {
  listen: { en: 'They are talking. What do you do?', tr: 'Kendi aralarında konuşuyorlar. Ne yaparsın?' },
  open: { en: 'You take a breath. How do you begin?', tr: 'Derin bir nefes aldın. Söze nasıl girersin?' },
  point: { en: 'You have the floor. What do you say?', tr: 'Söz sende. Ne dersin?' },
};
const LISTEN: Bilingual = { en: 'Keep listening', tr: 'Dinlemeye devam et' };
const STEP_IN: Bilingual = { en: 'Step in', tr: 'Söze gir' };
const BACK: Bilingual = { en: 'Not now, keep listening', tr: 'Şimdi değil, dinlemeye devam et' };

type Choice = { id: string; label: Bilingual | string; pick: () => void };
/** What the number keys and the buttons do now. */
function choicesOf(floor: State): Choice[] {
  const { choose, keepListening, stepIn } = useGame.getState();
  if (floor.step === 'listen')
    return [
      { id: 'listen', label: LISTEN, pick: keepListening },
      { id: 'step-in', label: STEP_IN, pick: stepIn },
    ];
  const lines: Choice[] = floorOptions(floor).map(({ id, text }) => ({ id, label: text, pick: () => choose(id) }));
  return floor.step === 'open' ? [...lines, { id: 'back', label: BACK, pick: keepListening }] : lines;
}

function Choices({ floor }: { floor: State }) {
  const heading = useRef<HTMLHeadingElement>(null);
  const isReady = useGuard();
  // Every new choice starts here for keyboards and screen readers.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);
  return (
    <>
      <h2 ref={heading} tabIndex={-1} className="question">
        <T {...QUESTION[floor.step]} />
      </h2>
      <ol className="choices">
        {choicesOf(floor).map(({ id, label, pick }, i) => (
          <li key={id}>
            <button type="button" className={id === 'back' ? 'choice choice--back' : 'choice'} data-back={id === 'back' ? '' : undefined} aria-keyshortcuts={`${i + 1}`} onClick={() => isReady() && pick()}>
              <span className="number" aria-hidden="true">
                {i + 1}
              </span>
              {typeof label === 'string' ? <span lang="en">{label}</span> : <T {...label} />}
            </button>
          </li>
        ))}
      </ol>
    </>
  );
}

type Verdict = { icon: 'right' | 'almost' | 'wrong'; text: Bilingual };
function verdictOn(floor: State): Verdict {
  if (floor.point !== null) {
    if (neededPoint(floor)) return { icon: 'wrong', text: { en: 'Your point got lost', tr: 'Söylemek istediğin kayboldu' } };
    return isDear(floor)
      ? { icon: 'almost', text: { en: 'A good point, but they only half listen', tr: 'Yerinde bir söz ama yarım kulakla dinliyorlar' } }
      : { icon: 'right', text: { en: 'They heard you', tr: 'Seni duydular' } };
  }
  const entry = entryOf(floor);
  if (!entry) return { icon: 'wrong', text: { en: 'They go on talking', tr: 'Konuşmaya devam ediyorlar' } };
  return entry.price === 0
    ? { icon: 'right', text: { en: 'You have the floor', tr: 'Söz sende' } }
    : { icon: 'almost', text: { en: 'You have the floor, but at a price', tr: 'Söz sende ama bedeli var' } };
}

function Outcome({ floor, feedback }: { floor: State; feedback: Feedback }) {
  const { icon, text } = verdictOn(floor);
  const needed = neededPoint(floor);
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
    </Sheet>
  );
}

/** Your side of the conversation: wait, get in, make your point. */
export default function Floor({ floor }: { floor: State }) {
  const feedback = useGame((s) => s.feedback);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen()) return;
      // A held Enter would answer and move on in one go.
      if (e.key === 'Enter' && e.repeat) e.preventDefault();
      if (feedback || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      choicesOf(floor)[Number(e.key) - 1]?.pick();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [floor, feedback]);

  if (feedback) return <Outcome floor={floor} feedback={feedback} />;
  return (
    <div className="task">
      <Choices key={floor.step} floor={floor} />
    </div>
  );
}

const MOMENT: Record<Cue, Bilingual> = {
  mid: { en: 'Not free yet', tr: 'Sıra boşta değil' },
  urgent: { en: 'Not free, but it could not wait', tr: 'Sıra boşta değil ama iş bekleyemezdi' },
  gap: { en: 'Free', tr: 'Sıra boşta' },
  ask: { en: 'Free: an open question', tr: 'Sıra boşta: herkese soruldu' },
  closing: { en: 'The last free moment', tr: 'Son boş an' },
  closed: { en: 'Decided', tr: 'Karar çıktı' },
};

/** The conversation once more: now it may be said where the turn was free. */
function Moments({ floor }: { floor: State }) {
  const cast = useGame((s) => s.situation!.cast);
  return (
    <>
      <h2 className="moments">
        <T en="Where the turn was free" tr="Sıra nerede boştaydı?" />
      </h2>
        {momentsOf(floor).map(({ speaker, say, cue, clue, isFree, tried }, i) => {
          const { name, seat } = cast.find((member) => member.id === speaker)!;
          return (
            <div key={i} className="moment" data-free={isFree || undefined}>
              <p data-seat={seat}>
                <strong>{name}:</strong> <Say text={say} turkish={false} />
              </p>
              <p className="moment-kind">
                {isFree && <Icon name="right" />}
                <T {...MOMENT[cue]} />
              </p>
              {tried && (
                <p>
                  <b>
                    <T en="You:" tr="Sen:" />
                  </b>{' '}
                  <span lang="en">{tried}</span>
                </p>
              )}
              {(isFree || tried) && <Flip text={clue} />}
            </div>
          );
        })}
    </>
  );
}

export function FloorResult() {
  const scene = useScene()!;
  const floor = useGame((s) => s.floor!);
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
            <T en="Try another moment" tr="Başka bir anı dene" />
          </button>
          <button type="button" className="primary primary--quiet second-way" onClick={() => isReady() && openBriefing(scene.situation)}>
            <T en="Practise the phrases" tr="Kalıpları çalış" />
          </button>
        </div>
      }
    >
      <div ref={words} tabIndex={-1} className="story">
        <Flip text={tellFloor(floor)} />
      </div>
      <LevelAfter />
      <Moments floor={floor} />
      <Phrases title={{ en: 'Practise again', tr: 'Bir daha çalış' }} ids={missed} />
      <Phrases title={{ en: 'You used these well', tr: 'Bunları yerinde kullandın' }} ids={floor.used.filter((id) => !missed.includes(id))} />
    </Sheet>
  );
}
