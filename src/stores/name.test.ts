import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { useName } from './name';

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => stored.set(key, value),
  });
  useName.setState(useName.getInitialState(), true);
});
afterEach(() => vi.unstubAllGlobals());

const again = () => {
  useName.setState(useName.getInitialState(), true);
  useName.getState().hydrate();
  return useName.getState();
};

test('you are asked once, also if you do not say', () => {
  expect(again()).toMatchObject({ name: '', isAsked: false });
  useName.getState().setName('');
  expect(again()).toMatchObject({ name: '', isAsked: true });
  useName.getState().setName(' deniz ');
  expect(again()).toMatchObject({ name: 'Deniz', isAsked: true });
});

test('blocked storage keeps the name for this visit', () => {
  vi.stubGlobal('localStorage', undefined);
  useName.getState().hydrate();
  useName.getState().setName('Deniz');
  expect(useName.getState()).toMatchObject({ name: 'Deniz', isAsked: true });
});
