import { useEffect, useState, useSyncExternalStore } from 'react';
import { setMusic } from '../music/music';
import { setNature } from '../nature/nature';
import { useGame } from '../stores/game';
import { useVoice } from '../stores/voice';
import { useWorld } from '../stores/world';
import { wakeContext } from '../voice/context';
import type { Volume } from '../voice/volume';
import { useSaved } from './useSaved';

const onVisibility = (change: () => void) => {
  document.addEventListener('visibilitychange', change);
  return () => document.removeEventListener('visibilitychange', change);
};

/** One thing that plays in the background, with its own switch in the menu. */
function useSwitch(key: string, volume: Volume, set: (volume: Volume) => void) {
  const [isOff, setIsOff] = useSaved(key);
  const mine = isOff ? 'off' : volume;
  useEffect(() => set(mine), [set, mine]);
  return { isOn: !isOff, setOn: (isOn: boolean) => setIsOff(!isOn) };
}

/** Plays the tune and the sounds of the forest, and decides how loud they may be right now. The menu does not change that, so its switches can be heard. */
export function useBackground(isMuted: boolean) {
  const [available, setAvailable] = useState(false);
  // Without the forest, the map shows the title page again.
  const hasFailed = useWorld((s) => s.hasFailed);
  const isWalking = useWorld((s) => s.mode === 'walking');
  const isInside = useGame((s) => s.screen !== 'map' || !hasFailed) && isWalking;
  const isSpeaking = useVoice((s) => s.isSpeaking);
  const isListening = useVoice((s) => s.isListening);
  const isHidden = useSyncExternalStore(onVisibility, () => document.hidden, () => false);
  const isPlaying = available && isInside && !isMuted && !isListening && !isHidden;
  const volume = !isPlaying ? 'off' : isSpeaking ? 'low' : 'full';

  useEffect(() => setAvailable(typeof AudioContext === 'function'), []);
  const music = useSwitch('ingilizce.musicOff', volume, setMusic);
  const nature = useSwitch('ingilizce.natureOff', volume, setNature);
  // A browser may refuse the first sound, or stop it for a phone call. The next touch or key brings it back.
  const isHeard = isPlaying && (music.isOn || nature.isOn);
  useEffect(() => {
    if (!isHeard) return;
    const events = ['click', 'touchend', 'keydown'];
    events.forEach((event) => window.addEventListener(event, wakeContext));
    return () => events.forEach((event) => window.removeEventListener(event, wakeContext));
  }, [isHeard]);

  return { available, music, nature };
}
