import { useContext, useEffect, useRef, useState } from 'react';
import { dream } from '../game/dream';
import { address } from '../game/name';
import { NOTHING } from '../game/recall';
import type { Bilingual, TrapKind } from '../game/schema';
import type { Feedback, Round } from '../game/types';
import { useGame } from '../stores/game';
import { isMenuOpen } from '../stores/menu';
import { useName } from '../stores/name';
import Build from './Build';
import { DreamTag, useIsDream } from './Dream';
import Icon from './Icon';
import Recall from './Recall';
import Speak from './Speak';
import { Flip, LanguageTag, Say, T, Turkish } from './text';
import { useGuard } from './useGuard';

type ChoiceRound = Extract<Round, { options: unknown }>;

const useMember = (id: string) => useGame((s) => s.situation!.cast.find((member) => member.id === id)!);

/** One film subtitle: the speaker's name in their colour, and the Turkish one tap away. */
function Caption({ name, seat, line, className }: { name: string; seat: string; line: Bilingual; className?: string }) {
  const [flipped, setFlipped] = useState(false);
  const turkish = useContext(Turkish) !== flipped;
  return (
    <button type="button" className={className} data-seat={seat} onClick={() => setFlipped(!flipped)}>
      <span className="line">
        <b>{name}:</b> <Say text={line} turkish={turkish} /> <LanguageTag turkish={turkish} />
      </span>
    </button>
  );
}

/** What is being said. After your answer: your line, then theirs. */
export function Subtitles({ round }: { round: Round }) {
  const feedback = useGame((s) => s.feedback);
  const { name, seat } = useMember(round.speaker);
  if (!feedback?.reaction) {
    // Here the Turkish line would give the answer away.
    const isSecret = round.kind === 'decode' && !feedback;
    return (
      <div className="subtitles">
        {isSecret ? (
          <p data-seat={seat}>
            <span className="line">
              <b>{name}:</b> {round.line.en}
            </span>
          </p>
        ) : (
          <Caption name={name} seat={seat} line={round.line} />
        )}
      </div>
    );
  }
  return (
    <div className="subtitles">
      <p>
        <span className="line">
          <b>
            <T en="You:" tr="Sen:" />
          </b>{' '}
          {feedback.answer}
        </span>
      </p>
      <Caption key="reply" className="reply" name={name} seat={seat} line={feedback.reaction.line} />
    </div>
  );
}

/** Reads each new line to screen readers. It must stay in the page: text that arrives with its live region is not read. */
export function Announcer() {
  const you = useName((s) => s.name);
  const line = useGame((s) => {
    const round = s.screen === 'meeting' && s.rounds[s.index];
    if (!round) return '';
    const { name } = s.situation!.cast.find((member) => member.id === round.speaker)!;
    return `${name}: ${(s.feedback?.reaction?.line ?? round.line).en}`;
  });
  return (
    <p className="sr-only" aria-live="polite">
      {address(line, you)}
    </p>
  );
}

/** The goal stays in sight: some answers are good English and still give it up. */
export function Goal() {
  const { title, goal } = useGame((s) => (s.mode === 'dream' ? dream : s.situation!));
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="aim">
      <h1 className="sr-only">
        <T {...title} />
      </h1>
      <button type="button" data-wood="light" aria-expanded={isOpen} onClick={() => setIsOpen(!isOpen)}>
        <T en="Your goal" tr="Hedefin" />
      </button>
      {isOpen && (
        <p data-wood="light">
          <T {...goal} />
        </p>
      )}
    </div>
  );
}

function Question({ round }: { round: Round }) {
  const { name } = useMember(round.speaker);
  const isDream = useIsDream();
  const heading = useRef<HTMLHeadingElement>(null);
  // A new round starts here for keyboards and screen readers.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  const text: Bilingual = {
    decode: { en: `What does ${name} really mean?`, tr: `${name} aslında ne demek istiyor?` },
    build: { en: `Answer ${name}. You want to say:`, tr: `${name} cevap bekliyor. Demek istediğin:` },
    recall: { en: `Answer ${name} from memory. You want to say:`, tr: `${name} cevap bekliyor. Aklından yaz. Demek istediğin:` },
    reply: { en: `What do you say to ${name}?`, tr: `${name} cevap bekliyor. Ne dersin?` },
  }[round.kind];
  const rudest: Bilingual = { en: `What is the rudest thing to say to ${name}?`, tr: `${name} cevap bekliyor. En kaba cevap hangisi?` };
  return (
    <h2 ref={heading} tabIndex={-1} className="question">
      {round.isReturn && (
        <>
          <T en="Once more." tr="Bir daha." />{' '}
        </>
      )}
      {isDream && <DreamTag />}
      <T {...(isDream ? rudest : text)} />
    </h2>
  );
}

function Choices({ round }: { round: ChoiceRound }) {
  const choose = useGame((s) => s.choose);
  const isReady = useGuard();
  return (
    <ol className="choices">
      {round.options.map((option, i) => (
        <li key={option.id}>
          <button
            type="button"
            className="choice"
            aria-keyshortcuts={`${i + 1}`}
            onClick={() => isReady() && choose(option.id)}
          >
            <span className="number" aria-hidden="true">
              {i + 1}
            </span>
            <span>{option.text}</span>
          </button>
        </li>
      ))}
    </ol>
  );
}

const TRAP: Record<TrapKind, Bilingual> = {
  grammar: { en: 'Grammar slip', tr: 'Dil bilgisi hatası' },
  'too-blunt': { en: 'Too blunt', tr: 'Fazla sert' },
  'too-weak': { en: 'Too weak', tr: 'Fazla zayıf' },
  'word-for-word': { en: 'Word for word from Turkish', tr: 'Türkçeden kelime kelime çeviri' },
  'off-topic': { en: 'Beside the point', tr: 'Konu dışı' },
};

const verdictOn = (round: Round, feedback: Feedback, isDream: boolean): Bilingual => {
  if (isDream) return feedback.correct ? { en: 'Wonderfully rude', tr: 'Şahane bir kabalık' } : { en: 'Not rude enough', tr: 'Yeterince kaba değil' };
  const isDecode = round.kind === 'decode';
  if (feedback.correct) return isDecode ? { en: 'Exactly', tr: 'Aynen öyle' } : { en: 'That works', tr: 'Tam yerinde' };
  if (round.kind === 'recall' && feedback.answer === NOTHING) return { en: 'Not this time', tr: 'Bu sefer aklına gelmedi' };
  const trap = 'options' in round ? round.options.find((o) => o.text === feedback.answer)?.trap : feedback.trap;
  if (trap) return TRAP[trap];
  return isDecode ? { en: 'Not what they mean', tr: 'Kastettiği bu değil' } : { en: 'Not quite', tr: 'Tam olmadı' };
};

function Outcome({ round, feedback }: { round: Round; feedback: Feedback }) {
  const phrase = useGame((s) => s.situation!.phrases.find((p) => p.id === feedback.phraseId)!);
  const next = useGame((s) => s.next);
  const isDream = useIsDream();
  const button = useRef<HTMLButtonElement>(null);
  const isReady = useGuard();
  useEffect(() => button.current?.focus({ preventScroll: true }), []);

  return (
    <div className="outcome">
      <div id="why" className="why">
        <h2 className="verdict">
          <Icon name={feedback.correct ? 'right' : 'wrong'} />
          <T {...verdictOn(round, feedback, isDream)} />
        </h2>
        <Flip text={feedback.why} />
        {feedback.note && (
          <p className="note">
            <T {...feedback.note} />
          </p>
        )}
      </div>
      <div className="phrase">
        {isDream && (
          <p className="awake">
            <T en="When you are awake, say:" tr="Uyanıkken şunu söyle:" />
          </p>
        )}
        <p className="phrase-text">{phrase.text}</p>
        <p>{round.kind === 'decode' ? phrase.meaning.text : <span lang="tr">{phrase.tr}</span>}</p>
      </div>
      <div className="actions">
        <button
          ref={button}
          type="button"
          className="primary"
          aria-describedby="why"
          onClick={() => isReady() && next()}
        >
          <T en="Next" tr="Devam" />
        </button>
      </div>
    </div>
  );
}

/** Your side of a round. The question keeps its space while the outcome covers it, so nothing jumps. */
export default function Meeting({ round }: { round: Round }) {
  const feedback = useGame((s) => s.feedback);
  const choose = useGame((s) => s.choose);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isMenuOpen()) return;
      // A held Enter would answer and move on in one go.
      if (e.key === 'Enter' && e.repeat) e.preventDefault();
      if (!('options' in round) || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const option = round.options[Number(e.key) - 1];
      if (option) choose(option.id);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [round, choose]);

  return (
    <>
      <div className="task" data-answered={feedback ? true : undefined}>
        <Question round={round} />
        {round.kind === 'build' ? <Build round={round} /> : round.kind === 'recall' ? <Recall round={round} /> : <Choices round={round} />}
        {round.kind === 'reply' && <Speak round={round} />}
      </div>
      {feedback && <Outcome round={round} feedback={feedback} />}
    </>
  );
}
