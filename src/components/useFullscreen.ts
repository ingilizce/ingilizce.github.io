import { useEffect, useState } from 'react';
import { useGame } from '../stores/game';
import { useWorld } from '../stores/world';

const KEY = 'ingilizce.window';

/** Set when somebody turned full screen off: then the game does not start it by itself again. */
function wantsWindow() {
  try {
    return localStorage.getItem(KEY) === 'true';
  } catch {
    return false;
  }
}
function saveWindow(value: boolean) {
  try {
    localStorage.setItem(KEY, String(value));
  } catch {}
}

const isInstalled = () =>
  matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Only inside a click or key press; a browser that refuses changes nothing. */
const start = () => document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});

/**
 * Phones play on the whole screen from the moment you walk in. Safari on an iPhone allows that for videos only: there
 * the game must be opened from the Home Screen, so `needsHomeScreen` offers to show how.
 */
export function useFullscreen() {
  const [state, setState] = useState({ available: false, isOn: false, needsHomeScreen: false });

  useEffect(() => {
    const available = document.fullscreenEnabled === true && !isInstalled();
    const update = () =>
      setState({
        available,
        isOn: document.fullscreenElement !== null,
        needsHomeScreen: !document.fullscreenEnabled && /iPhone|iPod/.test(navigator.userAgent) && !isInstalled(),
      });
    update();
    document.addEventListener('fullscreenchange', update);

    let isAsked = !available || !matchMedia('(pointer: coarse)').matches || wantsWindow();
    // The stores tell us during the very click that changed them, so the browser still allows it.
    const begin = () => {
      if (isAsked) return;
      isAsked = true;
      if (!document.fullscreenElement) void start();
    };
    const unsubscribeWorld = useWorld.subscribe((now, before) => now.mode !== before.mode && begin());
    const unsubscribeGame = useGame.subscribe((now, before) => now.screen !== before.screen && begin());
    return () => {
      document.removeEventListener('fullscreenchange', update);
      unsubscribeWorld();
      unsubscribeGame();
    };
  }, []);

  const setOn = (isOn: boolean) => {
    saveWindow(!isOn);
    if (isOn) void start();
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  };
  return { ...state, setOn };
}
