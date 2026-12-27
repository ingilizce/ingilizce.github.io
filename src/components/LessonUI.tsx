import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ANCHORS,
  MOVABLES,
  NOUNS,
  PREPS,
  TR_NOUN,
  TR_PREP,
  commandTr,
  describe,
  describeTr,
  type Command,
  type Noun,
} from '../lesson/words';
import {
  PHASES,
  currentTask,
  isPhaseDone,
  isTaskDone,
  tasksOf,
  useLesson,
  type LessonState,
  type Phase,
} from '../stores/lesson';
import Mover from './Mover';
import Sentence, { EMPTY, SLOTS, tileStyle, type Draft, type Slot } from './Sentence';
import { useSaved } from './useSaved';
import { useSpeech } from './useSpeech';

const PHASE_TR: Record<Phase, string> = {
  meet: 'Tanı',
  move: 'Taşı',
  listen: 'Dinle',
  say: 'Kur',
  free: 'Oyna',
};

/** The sentences the room cannot carry out. "next to" always works. */
const IMPOSSIBLE_TR: Record<string, string> = {
  'in table': 'Masanın içi yok ki! Başka bir yer dene.',
  'in chair': 'Sandalyenin içi yok ki! Başka bir yer dene.',
  'on box': 'Cümlen doğru, ama kutunun üstü açık. Başka bir yer dene.',
  'under box': 'Cümlen doğru, ama kutunun altında yer yok. Başka bir yer dene.',
};

const En = ({ children }: { children: ReactNode }) => (
  <span lang="en" className="en">
    {children}
  </span>
);

const isWhole = (d: Draft): d is Command => !!d.movable && !!d.prep && !!d.anchor;
const isSame = (a: Draft, b: Draft) => SLOTS.every((slot) => a[slot] === b[slot]);
const firstEmpty = (d: Draft) => SLOTS.find((slot) => !d[slot]) ?? null;

/** What was done against what was asked, naming only the parts that differ. */
const wrongMove = (said: Command, task: Command) => (
  <>
    <span className="part">
      Şu an: <En>{describe(said)}</En>
    </span>{' '}
    <span className="part">
      İstenen:{' '}
      <En>
        {said.movable !== task.movable && `the ${task.movable} `}
        {task.prep} the {task.anchor}.
      </En>
    </span>
  </>
);
const wrongSentence = (said: Command, task: Command) => (
  <>
    Cümlen doğru, oda yaptı. Ama hedef{' '}
    <En>{said.movable !== task.movable ? `the ${said.movable}` : `${said.prep} the ${said.anchor}`}</En>{' '}
    değil.
  </>
);

/** The one line of Turkish guidance above the sentence. */
const noteFor = (s: LessonState, drafting: boolean): ReactNode => {
  const task = currentTask(s);
  if (s.feedback && !drafting) {
    const { kind, said } = s.feedback;
    if (kind === 'impossible') return IMPOSSIBLE_TR[`${said.prep} ${said.anchor}`];
    if (kind === 'wrong' && task) return s.phase === 'say' ? wrongSentence(said, task) : wrongMove(said, task);
    return s.phase === 'say' ? 'Oda seni anladı.' : 'Evet, tam orası.';
  }
  switch (s.phase) {
    case 'meet':
      return isPhaseDone(s) ? 'Altı kelime tamam.' : 'Eşyalara dokun, adlarını duy.';
    case 'move':
      if (isPhaseDone(s)) return 'Dört yeri de buldun.';
      return s.last ? 'Güzel. Başka bir yere de koy.' : 'Kediyi, topu ya da fincanı sürükle.';
    case 'listen':
      return 'Dinle ve yap.';
    case 'say':
      return 'Soluk eşya hedefi gösteriyor. Cümleyi kur.';
    case 'free':
      if (s.last || drafting) return 'Oda senin. Sürükle ya da cümle kur.';
      return s.met.length === NOUNS.length && s.foundPreps.length === PREPS.length
        ? '6 kelime ve 4 yer öğrendin. Oda artık senin.'
        : 'Oda senin. Sürükle ya da cümle kur.';
  }
};

const progressOf = (s: LessonState) => {
  if (s.phase === 'meet') return s.met.length / NOUNS.length;
  if (s.phase === 'move') return s.foundPreps.length / PREPS.length;
  if (s.phase === 'free') return 1;
  return (s.taskIndex + (isTaskDone(s) ? 1 : 0)) / tasksOf(s.phase).length;
};

function Progress({ onGo }: { onGo: (phase: Phase) => void }) {
  const phase = useLesson((s) => s.phase);
  const progress = useLesson(progressOf);
  const [best, setBest] = useState<Partial<Record<Phase, number>>>({});
  const reached = (p: Phase) => (p === phase ? progress : best[p] === 1 ? 1 : 0);

  useEffect(() => {
    setBest((b) => ({ ...b, [phase]: Math.max(b[phase] ?? 0, progress) }));
  }, [phase, progress]);

  return (
    <nav className="progress" aria-label="Bölümler">
      {PHASES.map((p) => (
        <button
          key={p}
          type="button"
          className="step"
          aria-current={p === phase ? 'step' : undefined}
          onClick={() => onGo(p)}
        >
          {PHASE_TR[p]}
          {best[p] === 1 && p !== phase && <span className="sr-only">, tamamlandı</span>}
          <span className="bar">
            <span style={{ transform: `scaleX(${reached(p)})` }} />
          </span>
        </button>
      ))}
    </nav>
  );
}

function Icon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
const SPEAKER = 'M4 9.5v5h3.5L12 18.5v-13L7.5 9.5z';
const ICONS = {
  repeat: 'M5 12a7 7 0 1 0 2.2-5.1M5 4.5v4h4',
  sound: `${SPEAKER}M15.5 9.2a4 4 0 0 1 0 5.6M18 6.7a7.5 7.5 0 0 1 0 10.6`,
  muted: `${SPEAKER}M16 9.5l5 5M21 9.5l-5 5`,
};

export default function LessonUI({ roomFailed = false }: { roomFailed?: boolean }) {
  const phase = useLesson((s) => s.phase);
  const task = useLesson(currentTask);
  const taskDone = useLesson(isTaskDone);
  const phaseDone = useLesson(isPhaseDone);
  const held = useLesson((s) => s.held);
  const hover = useLesson((s) => s.hover);
  const focused = useLesson((s) => s.focused);
  const met = useLesson((s) => s.met);
  const foundPreps = useLesson((s) => s.foundPreps);
  const feedback = useLesson((s) => s.feedback);
  const last = useLesson((s) => s.last);
  const { tap, say, repeat, nextTask, goTo } = useLesson.getState();

  const speech = useSpeech();
  const [trChoice, setTrChoice] = useSaved<boolean | null>('ingilizce:turkish', null);
  const turkish = trChoice ?? phase === 'meet';

  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [slot, setSlot] = useState<Slot | null>('movable');
  const panel = useRef<HTMLElement>(null);
  const note = useRef<HTMLParagraphElement>(null);
  const tray = useRef<HTMLDivElement>(null);

  const builds = phase === 'say' || phase === 'free';
  /** The draft has moved on from the sentence the feedback talks about. */
  const drafting =
    builds && !taskDone && !isSame(draft, feedback?.said ?? EMPTY) && !(last && isSame(draft, EMPTY));
  const canContinue = taskDone || phaseDone;

  const clearDraft = () => {
    setDraft(EMPTY);
    setSlot('movable');
  };
  // Free play: a sentence the room has carried out makes way for a new one.
  useEffect(() => {
    if (phase === 'free' && last) clearDraft();
  }, [phase, last]);
  // After a miss, reopen the first word that has to change.
  useEffect(() => {
    if (!builds || !feedback || feedback.kind === 'correct') return;
    const { said } = feedback;
    setSlot(feedback.kind === 'wrong' && task ? (SLOTS.find((k) => said[k] !== task[k]) ?? null) : 'prep');
  }, [builds, feedback, task]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') useLesson.getState().drop(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Controls replace each other here. If the focused one went away, hand focus to its successor.
  const hadFocus = useRef(false);
  useLayoutEffect(() => {
    const active = document.activeElement;
    if (!hadFocus.current || (active && active !== document.body)) return;
    const next =
      panel.current?.querySelector<HTMLElement>('.devam') ??
      tray.current?.querySelector<HTMLElement>('.mover button, .say, .tile') ??
      note.current;
    next?.focus();
  });

  // Devam comes before the tray in reading order, so take keyboard users there.
  useEffect(() => {
    if (canContinue && hadFocus.current) panel.current?.querySelector<HTMLElement>('.devam')?.focus();
  }, [canContinue]);

  const choose = (word: string) => {
    if (!slot) return;
    const next = { ...draft, [slot]: word } as Draft;
    setDraft(next);
    setSlot(firstEmpty(next));
  };
  const go = (to: Phase) => {
    clearDraft();
    goTo(to);
  };
  const advance = () => {
    if (phaseDone) go(PHASES[PHASES.indexOf(phase) + 1] ?? 'free');
    else {
      clearDraft();
      nextTask();
    }
    note.current?.focus();
  };

  const live: Draft | null = held ? { movable: held, prep: hover?.prep ?? null, anchor: hover?.anchor ?? null } : null;

  let sentence: ReactNode;
  let translation = '';
  if (phase === 'meet') {
    sentence = (
      <p className="sentence sentence--word">
        {focused ? (
          <span key={focused} lang="en" className="word" style={tileStyle(focused)}>
            {focused}
          </span>
        ) : (
          <span className="word word--blank" />
        )}
        {focused && turkish && <span className="gloss">{TR_NOUN[focused]}</span>}
      </p>
    );
  } else if (phase === 'move') {
    const words = live ?? last ?? EMPTY;
    sentence = <Sentence kind="is" words={words} />;
    if (isWhole(words)) translation = describeTr(words);
  } else if (phase === 'listen' && task) {
    sentence = taskDone ? <Sentence kind="is" words={task} /> : <Sentence kind="put" words={task} />;
    translation = taskDone ? describeTr(task) : commandTr(task);
  } else if (phase === 'say' && task) {
    sentence = taskDone ? (
      <Sentence kind="is" words={task} />
    ) : (
      <Sentence kind="put" words={draft} active={slot} onSlot={setSlot} />
    );
    translation = taskDone ? describeTr(task) : `Hedef: ${commandTr(task)}`;
  } else if (live) {
    sentence = <Sentence kind="is" words={live} />;
    if (isWhole(live)) translation = describeTr(live);
  } else if (last && !drafting) {
    sentence = <Sentence kind="is" words={last} />;
    translation = describeTr(last);
  } else {
    sentence = <Sentence kind="put" words={draft} active={slot} onSlot={setSlot} />;
    if (isWhole(draft)) translation = commandTr(draft);
  }

  const choices = slot === 'movable' ? MOVABLES : slot === 'prep' ? PREPS : ANCHORS;
  const canRepeat = phase === 'listen' || !!last || !!focused;
  const noteContent = noteFor(useLesson.getState(), drafting);

  return (
    <div className="ui">
      <Progress onGo={go} />

      <section
        ref={panel}
        className="panel"
        aria-label="Ders"
        onFocus={() => (hadFocus.current = true)}
        onBlur={(e) => {
          // A removed control blurs to nothing; only a real move elsewhere counts as leaving.
          if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) hadFocus.current = false;
        }}
        onPointerDown={() => (hadFocus.current = false)}
      >
        <div className="note-row">
          <p ref={note} className="note" tabIndex={-1}>
            {noteContent}
          </p>
          {canContinue && (
            <button type="button" className="action devam" onClick={advance}>
              Devam
            </button>
          )}
          {phase === 'free' && (
            <button type="button" className="quiet" onClick={() => go('meet')}>
              Baştan başla
            </button>
          )}
        </div>

        {sentence}

        <div className="tray" ref={tray}>
          {phase === 'meet' &&
            NOUNS.map((noun) => (
              <NounSlot key={noun} noun={noun} met={met.includes(noun)} turkish={turkish} onTap={tap} />
            ))}

          {phase === 'move' && (
            <ul className="found" aria-label="Bulduğun yerler">
              {PREPS.map((prep) =>
                foundPreps.includes(prep) ? (
                  <li key={prep} lang="en" className="tile">
                    {prep}
                  </li>
                ) : (
                  <li key={prep} className="tile tile--blank">
                    <span className={turkish ? undefined : 'sr-only'}>{TR_PREP[prep]}</span>
                  </li>
                ),
              )}
            </ul>
          )}
          {(phase === 'move' || (phase === 'listen' && !taskDone)) && <Mover open={roomFailed} />}

          {builds &&
            !taskDone &&
            !held &&
            (slot ? (
              choices.map((word) => (
                <button
                  key={word}
                  type="button"
                  lang="en"
                  className="tile"
                  style={tileStyle(word)}
                  onClick={() => choose(word)}
                >
                  {word}
                </button>
              ))
            ) : (
              <button type="button" className="action say" onClick={() => isWhole(draft) && say(draft)}>
                Söyle
              </button>
            ))}
        </div>

        <div className="tools">
          <button type="button" className="quiet" aria-pressed={turkish} onClick={() => setTrChoice(!turkish)}>
            Türkçesi
          </button>
          <p className="translation">{turkish && translation}</p>
          {speech.available && (
            <>
              <button
                type="button"
                className="icon"
                aria-label="Tekrar dinle"
                disabled={speech.muted || !canRepeat}
                onClick={repeat}
              >
                <Icon d={ICONS.repeat} />
              </button>
              <button
                type="button"
                className="icon"
                aria-label="Ses"
                aria-pressed={!speech.muted}
                onClick={() => speech.setMuted(!speech.muted)}
              >
                <Icon d={speech.muted ? ICONS.muted : ICONS.sound} />
              </button>
            </>
          )}
        </div>
      </section>

      {/* Results only: hovering never changes this text. */}
      <p className="sr-only" aria-live="polite">
        {phase === 'meet' && focused && (
          <>
            <En>{focused}</En>, {TR_NOUN[focused]}.{' '}
          </>
        )}
        {last && !(phase === 'listen' && feedback?.kind === 'wrong') && <En>{describe(last)} </En>}
        {phase === 'listen' && task && !feedback && <En>{`Put the ${task.movable} ${task.prep} the ${task.anchor}. `}</En>}
        {(feedback || phaseDone || !last) && !held && !drafting && noteContent}
        {phase === 'say' && task && !feedback && ` Hedef: ${commandTr(task)}`}
      </p>
    </div>
  );
}

function NounSlot(props: { noun: Noun; met: boolean; turkish: boolean; onTap: (noun: Noun) => void }) {
  const { noun, met, turkish, onTap } = props;
  return (
    <button
      type="button"
      className={met ? 'tile' : 'tile tile--blank'}
      style={met ? tileStyle(noun) : undefined}
      onClick={() => onTap(noun)}
    >
      {met ? <span lang="en">{noun}</span> : <span className={turkish ? undefined : 'sr-only'}>{TR_NOUN[noun]}</span>}
    </button>
  );
}
