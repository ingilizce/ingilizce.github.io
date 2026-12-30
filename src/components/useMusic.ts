import { useEffect, useState, useSyncExternalStore } from 'react';
import { setMusic } from '../music/music';
import { useGame } from '../stores/game';
import { useVoice } from '../stores/voice';
import { useWorld } from '../stores/world';
import { wakeContext } from '../voice/context';
import { useSaved } from './useSaved';

const onVisibility = (change: () => void) => {
  document.addEventListener('visibilitychange', change);
  return () => document.removeEventListener('visibilitychange', change);
};

/** Plays the tune in the background, and decides how loud it may be right now. The menu does not change it, so its switch can be heard. */
export function useMusic(isMuted: boolean) {
  const [isOff, setIsOff] = useSaved('ingilizce.musicOff');
  const [available, setAvailable] = useState(false);
  // Without the forest, the map shows the title page again.
  const hasFailed = useWorld((s) => s.hasFailed);
  const isWalking = useWorld((s) => s.mode === 'walking');
  const isInside = useGame((s) => s.screen !== 'map' || !hasFailed) && isWalking;
  const isSpeaking = useVoice((s) => s.isSpeaking);
  const isListening = useVoice((s) => s.isListening);
  const isHidden = useSyncExternalStore(onVisibility, () => document.hidden, () => false);
  const isPlaying = available && isInside && !isMuted && !isOff && !isListening && !isHidden;
  const volume = !isPlaying ? 'off' : isSpeaking ? 'low' : 'full';

  useEffect(() => setAvailable(typeof AudioContext === 'function'), []);
  useEffect(() => setMusic(volume), [volume]);
  // A browser may refuse the first sound, or stop it for a phone call. The next touch or key brings it back.
  useEffect(() => {
    if (!isPlaying) return;
    const events = ['click', 'touchend', 'keydown'];
    events.forEach((event) => window.addEventListener(event, wakeContext));
    return () => events.forEach((event) => window.removeEventListener(event, wakeContext));
  }, [isPlaying]);

  return { available, isOn: !isOff, setOn: (isOn: boolean) => setIsOff(!isOn) };
}
