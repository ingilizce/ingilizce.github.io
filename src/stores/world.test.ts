import { beforeEach, expect, it } from 'vitest';
import { folk } from '../game/content';
import { useGame } from './game';
import { MEETING, helloLine, useWorld } from './world';

const greta = folk[0];
beforeEach(() => {
  useGame.setState({ screen: 'map', situation: null });
  useWorld.setState({ mode: 'walking', near: null, talk: null });
});

it('says every line once and then stops', () => {
  const { setNear, act } = useWorld.getState();
  setNear(greta.id);
  const heard = greta.lines.map(() => {
    act();
    return helloLine(useWorld.getState().talk)!.line.en;
  });
  expect(heard).toEqual(greta.lines.map((line) => line.en));
  act();
  expect(useWorld.getState().talk).toBeNull();
});

it('ends the conversation when you walk away', () => {
  const { setNear, act } = useWorld.getState();
  setNear(greta.id);
  act();
  setNear(null);
  expect(useWorld.getState().talk).toBeNull();
});

it('opens the briefing at the table', () => {
  useWorld.getState().setNear(MEETING);
  useWorld.getState().act();
  expect(useGame.getState().screen).toBe('briefing');
});

it('does nothing when nobody is near or before you enter', () => {
  useWorld.getState().act();
  useWorld.setState({ mode: 'opening', near: MEETING });
  useWorld.getState().act();
  expect(useGame.getState().screen).toBe('map');
});
