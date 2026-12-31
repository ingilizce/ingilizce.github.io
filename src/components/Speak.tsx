import { useEffect, useRef, useState } from 'react';
import { createEar, type Ear } from '../hearing/ear';
import { canRecord, record, type Recording } from '../hearing/record';
import type { Bilingual } from '../game/schema';
import type { Round } from '../game/types';
import { useGame } from '../stores/game';
import { useMenu } from '../stores/menu';
import { useVoice } from '../stores/voice';
import Icon from './Icon';
import { Key } from './Pad';
import { T } from './text';
import { hush } from './useSpeech';

type SpokenRound = Extract<Round, { kind: 'reply' | 'room' }>;
type State = 'idle' | 'opening' | 'listening' | 'thinking' | 'unclear' | 'blocked' | 'broken';

const LABEL: Record<State, Bilingual> = {
  idle: { en: 'Say your answer', tr: 'Cevabını söyle' },
  opening: { en: 'Opening the microphone…', tr: 'Mikrofon açılıyor…' },
  listening: { en: 'Listening… tap when you finish', tr: 'Dinliyorum… bitince dokun' },
  thinking: { en: 'One moment…', tr: 'Bir saniye…' },
  unclear: { en: 'Say it again', tr: 'Tekrar söyle' },
  blocked: { en: 'Try the microphone again', tr: 'Mikrofonu tekrar dene' },
  broken: { en: 'Say your answer', tr: 'Cevabını söyle' },
};
const NOTE: Partial<Record<State, Bilingual>> = {
  unclear: {
    en: 'I could not tell which line that was. Say one of them again, or tap it.',
    tr: 'Hangi cümle olduğunu anlayamadım. Birini tekrar söyle ya da dokunup seç.',
  },
  blocked: {
    en: 'The microphone is off for this site. Allow it in your browser, or tap an answer.',
    tr: 'Bu sitede mikrofon kapalı. Tarayıcından izin ver ya da bir cevaba dokun.',
  },
  broken: {
    en: 'This device cannot recognise speech here. Tap an answer instead.',
    tr: 'Bu cihazda konuşma tanıma çalışmadı. Bir cevaba dokunarak devam et.',
  },
};
const FIRST: Bilingual = {
  en: 'The first time downloads about 20 MB. Your voice stays on this device.',
  tr: 'İlk seferde yaklaşık 20 MB indirilir. Sesin bu cihazdan çıkmaz.',
};

/** Loaded once per visit, and only if somebody wants to speak. */
let ear: Ear | null = null;
let loaded = 0;
/** Once it has failed, later rounds do not offer it again. */
let isBroken = false;
let showLoaded: (progress: number) => void = () => {};

function wakeEar() {
  ear ??= createEar(new Worker(new URL('../hearing/worker.ts', import.meta.url), { type: 'module' }), (progress) => {
    loaded = progress;
    showLoaded(progress);
  });
  return ear;
}

/** Answers a reply or room round by voice. Tapping an answer always works too. */
export default function Speak({ round }: { round: SpokenRound }) {
  const choose = useGame((s) => s.choose);
  const isAnswered = useGame((s) => s.feedback !== null);
  const isPaused = useMenu((s) => s.page !== null);
  const [state, setState] = useState<State>(isBroken ? 'broken' : 'idle');
  const [progress, setProgress] = useState(loaded);
  const button = useRef<HTMLButtonElement>(null);
  const recording = useRef<Recording>(null);
  /** Counts the attempts, so that one that was given up changes nothing. */
  const attempt = useRef(0);

  useEffect(() => {
    showLoaded = setProgress;
    return () => {
      showLoaded = () => {};
    };
  }, []);

  // However it ends, the music comes back when the microphone is no longer needed.
  const isListening = state === 'opening' || state === 'listening';
  useEffect(() => {
    if (!isListening) return;
    useVoice.setState({ isListening: true });
    return () => useVoice.setState({ isListening: false });
  }, [isListening]);

  // Leaving, tapping an answer or opening the menu closes the microphone.
  useEffect(() => {
    if (isAnswered || isPaused) return;
    return () => {
      attempt.current++;
      recording.current?.cancel();
      setState(isBroken ? 'broken' : 'idle');
    };
  }, [isAnswered, isPaused]);

  const listen = async () => {
    const mine = ++attempt.current;
    const isOver = () => mine !== attempt.current;
    hush();
    setState('opening');
    // The model loads while the learner speaks.
    const hearing = wakeEar();
    try {
      const now = await record((level) => button.current?.style.setProperty('--level', `${Math.min(1, level * 8)}`));
      if (isOver()) return now.cancel();
      recording.current = now;
      setState('listening');
    } catch {
      if (!isOver()) setState('blocked');
      return;
    }
    try {
      const sound = await recording.current.sound;
      if (!sound || isOver()) return;
      setState('thinking');
      const said = await hearing.which(sound, round.options.map((option) => option.text));
      if (isOver()) return;
      if (said === null) setState('unclear');
      else choose(round.options[said].id);
    } catch {
      isBroken = true;
      if (!isOver()) setState('broken');
    }
  };

  if (!canRecord()) return null;
  const isBusy = state === 'opening' || state === 'thinking' || state === 'broken';
  const isLoading = state === 'thinking' && progress < 1;
  const note = NOTE[state] ?? (progress < 1 ? FIRST : null);
  return (
    <div className="speak">
      <button
        ref={button}
        type="button"
        className="mic"
        data-state={state}
        aria-disabled={isBusy}
        onClick={() => {
          if (state === 'listening') recording.current?.finish();
          else if (!isBusy) void listen();
        }}
      >
        <Icon name="mic" />
        <span>
          <T {...LABEL[state]} />
          {isLoading && ` ${Math.floor(progress * 100)}%`}
        </span>
        <Key pad="y" />
      </button>
      <p className="speak-note" aria-live="polite">
        {note && <T {...note} />}
      </p>
    </div>
  );
}
