import { beforeEach, expect, test, vi } from 'vitest';

let session: { type: string };
let claimSession: (typeof import('./session'))['claimSession'];
beforeEach(async () => {
  session = { type: 'auto' };
  vi.stubGlobal('navigator', { audioSession: session });
  vi.resetModules();
  ({ claimSession } = await import('./session'));
});

test('music obeys the ring switch, voices do not, and the microphone comes first', () => {
  claimSession('music', true);
  expect(session.type).toBe('ambient');
  expect(claimSession('voice', true)).toBe(true);
  expect(session.type).toBe('playback');
  claimSession('microphone', true);
  expect(claimSession('voice', false)).toBe(false);
  expect(session.type).toBe('play-and-record');
  claimSession('microphone', false);
  expect(session.type).toBe('ambient');
});

test('without music it is as before: voices keep their setting, also after the microphone', () => {
  claimSession('voice', true);
  claimSession('voice', false);
  expect(session.type).toBe('playback');
  claimSession('microphone', true);
  claimSession('microphone', false);
  expect(session.type).toBe('playback');
});
