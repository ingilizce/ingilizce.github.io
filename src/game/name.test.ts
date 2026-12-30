import { expect, test } from 'vitest';
import { address, callsYou, cleanName, MAX_NAME } from './name';

test('a name keeps its letters and loses everything else', () => {
  expect(cleanName('  ayşe  nur ')).toBe('Ayşe Nur');
  expect(cleanName('ismail')).toBe('İsmail');
  expect(cleanName('I\u0307pek')).toBe('İpek');
  expect(cleanName('Jean-Luc O’Neil')).toBe("Jean-Luc O'Neil");
  expect(cleanName('<b>{name}</b> 42!')).toBe('Bnameb');
  expect(cleanName(' - 123 ')).toBe('');
  expect(cleanName('a'.repeat(50))).toHaveLength(MAX_NAME);
});

test('a line calls you by your name, or reads well without one', () => {
  const line = 'Who did you vote for, {name}, the owl or the hedgehog?';
  expect(callsYou(line)).toBe(true);
  expect(address(line, 'Ece')).toBe('Who did you vote for, Ece, the owl or the hedgehog?');
  expect(address(line, '')).toBe('Who did you vote for, the owl or the hedgehog?');
  expect(address('Good morning.', 'Ece')).toBe('Good morning.');
});
