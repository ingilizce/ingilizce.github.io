import { afterEach, expect, it, vi } from 'vitest';
import { deviceSpeak, type DevicePart } from './device';

afterEach(() => vi.unstubAllGlobals());

it('tells which part begins, and when all is said', () => {
  const said: { text: string; onstart?: () => void; onend?: () => void }[] = [];
  const speechSynthesis = { cancel: vi.fn(), getVoices: () => [], speak: (line: (typeof said)[number]) => said.push(line) };
  vi.stubGlobal('speechSynthesis', speechSynthesis);
  vi.stubGlobal('window', { speechSynthesis });
  vi.stubGlobal('SpeechSynthesisUtterance', class { constructor(public text: string) {} });
  vi.useFakeTimers();
  const part = (text: string): DevicePart => ({ text, name: '', role: 'left' });
  const [onOver, onPart] = [vi.fn(), vi.fn()];
  deviceSpeak([part('One.'), part('Two.')], onOver, onPart);
  for (const line of said) {
    line.onstart!();
    line.onend?.();
  }
  expect(onPart.mock.calls).toEqual([[0], [1]]);
  expect(onOver).toHaveBeenCalledTimes(1);
  vi.useRealTimers();
});
