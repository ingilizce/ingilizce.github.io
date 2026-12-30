import { useEffect, useState } from 'react';
import { findKeyword, folk } from '../game/content';
import { callsYou } from '../game/name';
import { useGame } from '../stores/game';
import { useName } from '../stores/name';
import { awaiting } from '../stores/overhear';
import { useSpoken, type Part } from '../stores/spoken';
import { useVoice } from '../stores/voice';
import { isKept, sceneOf, useWords } from '../stores/words';
import { helloLine, tableSituation, useWorld } from '../stores/world';
import { deviceSpeak, deviceStop, hasDevice, isEnglish, type Role } from '../voice/device';
import { createKitten, type Kitten } from '../voice/kitten';
import { createPlayer } from '../voice/player';
import { helloLines, upcoming, type Line } from '../voice/upcoming';
import { useSaved } from './useSaved';

const YOU = 'you';
/** Seconds between two people. */
const GAP = 0.15;
/** A slow device may need this long, in seconds; then the browser's own voice takes over. */
const PATIENCE = 4;

/** Those who only say hello borrow a voice and change its pitch. */
const HELLO: Record<string, { role: Role; pitch: number }> = {
  greta: { role: 'right', pitch: 1.08 },
  pip: { role: 'left', pitch: 1.35 },
  otto: { role: 'middle', pitch: 0.6 },
};

const canRunKitten = () => typeof WebAssembly === 'object' && typeof Worker === 'function' && typeof AudioContext === 'function';
const savesData = () => !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
const wait = (seconds: number) => new Promise<null>((resolve) => setTimeout(resolve, seconds * 1000, null));

const memberOf = (id: string) => (useGame.getState().situation ?? tableSituation).cast.find((member) => member.id === id);
/** Lines that call you by your name are made for that name. */
const named = (line: Line): Line => (callsYou(line.text) ? { ...line, name: useName.getState().name } : line);
const lineOf = ({ text, voice }: Part): Line =>
  named({ text, voice: (memberOf(voice) ?? folk.find((one) => one.id === voice))?.voice ?? YOU });
const forDevice = ({ text, voice }: Part) => ({ text, name: useName.getState().name, ...(HELLO[voice] ?? { role: memberOf(voice)?.seat ?? YOU }) });

/** Loaded once per visit, and only if somebody is going to speak. */
let kitten: Kitten | null = null;
const player = createPlayer();
/** Counts what was asked for, so that a line that comes too late stays unsaid. */
let turn = 0;

/** Everybody stops talking. */
export function hush() {
  turn++;
  player.stop();
  deviceStop();
  useVoice.setState({ heard: null, isSpeaking: false });
}

/** `onPart` hears which part is being said, as far as the voices tell, and null when they are done. */
async function say(parts: Part[], next: Line[] = [], onPart: (index: number | null) => void = () => {}) {
  hush();
  const mine = turn;
  const finish = () => {
    if (mine !== turn) return;
    useVoice.setState({ heard: null, isSpeaking: false });
    onPart(null);
  };
  /** With the browser's own voices, from this part on. */
  const speakHere = (from: number) => {
    player.enter();
    const over = () => {
      if (mine === turn) player.leave();
      finish();
    };
    deviceSpeak(parts.slice(from).map(forDevice), over, (i) => mine === turn && onPart(from + i));
  };
  useVoice.setState({ isSpeaking: true });
  if (!kitten?.isReady()) {
    useVoice.setState({ isLive: false });
    return speakHere(0);
  }
  player.unlock();
  useVoice.setState({ isLive: true });
  kitten.prepare([...parts.map(lineOf), ...next.map(named)]);
  for (const [i, part] of parts.entries()) {
    const clip = await Promise.race([kitten.clip(lineOf(part)), wait(PATIENCE)]);
    if (mine !== turn) return;
    if (!clip) {
      useVoice.setState({ isLive: false, heard: null });
      return speakHere(i);
    }
    const { from, to } = player.play(clip);
    useVoice.setState({ heard: { voice: part.voice, from, to, levels: clip.levels } });
    onPart(i);
    await wait(to - performance.now() / 1000 + GAP);
    if (mine !== turn) return;
  }
  finish();
}

/** Speaks what the stores say. The same words are always on screen, so silence is harmless. */
export function useSpeech() {
  const [muted, setMuted] = useSaved('ingilizce.muted');
  const [hasKitten, setHasKitten] = useState(false);
  const [hasEnglish, setHasEnglish] = useState(false);
  const isWalking = useWorld((s) => s.mode === 'walking');
  const available = hasKitten || hasEnglish;

  useEffect(() => {
    setHasKitten(canRunKitten() && !savesData());
    if (!hasDevice()) return;
    // Voices often load late, and an empty list may only mean "not yet".
    const check = () => {
      const all = speechSynthesis.getVoices();
      setHasEnglish(all.length === 0 || all.some(isEnglish));
    };
    check();
    speechSynthesis.addEventListener?.('voiceschanged', check);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', check);
  }, []);

  // A large download, so not before the visitor has come in.
  useEffect(() => {
    if (!isWalking || muted || !hasKitten || kitten) return;
    kitten = createKitten(new Worker(new URL('../voice/worker.ts', import.meta.url), { type: 'module' }));
    kitten.works.then(setHasKitten);
  }, [isWalking, muted, hasKitten]);

  useEffect(() => {
    if (!available || muted) return;
    const unsubscribe = useGame.subscribe((now, before) => {
      if (now.utterance?.id === before.utterance?.id) return;
      const { utterance, feedback } = now;
      if (!utterance) return hush();
      const reaction = feedback !== before.feedback && feedback?.reaction;
      const next = upcoming(now);
      if (!reaction) return void say([utterance], next);
      const reply = { text: reaction.line.en, voice: reaction.speaker };
      // After a miss, `utterance` is the phrase you needed, so it comes last.
      say(feedback.correct ? [utterance, reply] : [reply, utterance], next);
    });
    const unsubscribeWorld = useWorld.subscribe(({ talk, near }, before) => {
      const one = near !== before.near && folk.find(({ id }) => id === near);
      if (one) kitten?.prepare(helloLines(one).map(named));
      const overheard = near === before.near ? [] : awaiting(near);
      if (overheard.length) kitten?.prepare(overheard.map(lineOf));
      if (talk === before.talk) return;
      const said = helloLine(talk);
      if (said) say([{ text: said.line.en, voice: talk!.id }], helloLines(folk.find(({ id }) => id === talk!.id)!));
      else hush();
    });
    const unsubscribeWords = useWords.subscribe(({ find, practice }, before) => {
      if (find && find !== before.find) {
        // You hear the example with the card, and once more when you have put it back together.
        if (find.word !== before.find?.word || isKept(find)) say([{ text: findKeyword(find.word).example, voice: YOU }]);
        else if (!before.find.pieces) hush();
        return;
      }
      if (practice === before.practice) {
        if (find !== before.find) hush();
        return;
      }
      if (!practice) return hush();
      const { who, answer } = practice;
      const { use, reply, isRight, reaction, confused } = sceneOf(practice);
      const mine = { text: reply, voice: YOU };
      if (!answer) return void say([{ text: use.line.en, voice: who }], [mine, ...[use.reaction, confused].map(({ en }) => lineOf({ text: en, voice: who }))]);
      const theirs = { text: reaction.en, voice: who };
      // After a miss, the right answer comes last.
      say(isRight ? [mine, theirs] : [theirs, mine]);
    });
    const unsubscribeSpoken = useSpoken.subscribe(({ parts, next }, before) => {
      if (parts === before.parts) return;
      if (parts.length) say(parts, next.map(lineOf), (at) => useSpoken.setState(at === null ? { at, isOver: true } : { at }));
      else hush();
    });
    useSpoken.setState({ canSpeak: true });
    return () => {
      unsubscribe();
      unsubscribeSpoken();
      unsubscribeWorld();
      unsubscribeWords();
      hush();
      useVoice.setState({ isLive: false });
      useSpoken.setState({ canSpeak: false });
    };
  }, [available, muted]);

  return { available, muted, setMuted };
}
