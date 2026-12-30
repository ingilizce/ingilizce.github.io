/**
 * A gamepad that is not there, to try the game without one. Run it with `pnpm dev` in the console:
 *
 *   const { plugIn } = await import('/assets/fit/fake-pad.js');
 *   const pad = plugIn(window, 'xbox');   // or 'playstation', 'nintendo', or an id of your own
 *   await pad.press('a');  await pad.press('right', 3);  await pad.push('left', 0, 1, 1500);  pad.pull();
 *
 * `push` holds a stick (x to the right, y up) for some milliseconds; `hold` and `release` do the same for a button.
 */
const IDS = {
  xbox: 'Xbox Wireless Controller (STANDARD GAMEPAD Vendor: 045e Product: 0b13)',
  playstation: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)',
  nintendo: 'Pro Controller (STANDARD GAMEPAD Vendor: 057e Product: 2009)',
};
const NAMES = ['a', 'b', 'x', 'y', 'lb', 'rb', 'lt', 'rt', 'view', 'menu', 'ls', 'rs', 'up', 'down', 'left', 'right', 'home'];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

export function plugIn(view = window, id = 'xbox', index = 0) {
  const others = view.navigator.getGamepads.fakes ?? new Map();
  const pad = {
    id: IDS[id] ?? id, index, mapping: 'standard', connected: true, timestamp: 0, axes: [0, 0, 0, 0],
    buttons: NAMES.map(() => ({ pressed: false, touched: false, value: 0 })),
    /** What it was asked to shake like. */
    shaken: [],
    vibrationActuator: { playEffect: async (kind, how) => void pad.shaken.push(how) },
  };
  others.set(index, pad);
  view.navigator.getGamepads = Object.assign(() => [0, 1, 2, 3].map((i) => others.get(i) ?? null), { fakes: others });
  const tell = (name) => view.dispatchEvent(Object.assign(new view.Event(name), { gamepad: pad }));
  tell('gamepadconnected');
  const set = (name, isDown) => (pad.buttons[NAMES.indexOf(name)] = { pressed: isDown, touched: isDown, value: isDown ? 1 : 0 });
  const frames = async (count) => {
    for (let i = 0; i < count; i++) await new Promise((done) => view.requestAnimationFrame(done));
  };
  return {
    pad,
    hold: (name) => set(name, true),
    release: (name) => set(name, false),
    async press(name, times = 1) {
      for (let i = 0; i < times; i++) {
        set(name, true);
        await frames(3);
        set(name, false);
        await frames(3);
      }
    },
    async push(side, x, y, ms) {
      const at = side === 'left' ? 0 : 2;
      [pad.axes[at], pad.axes[at + 1]] = [x, -y];
      await wait(ms);
      [pad.axes[at], pad.axes[at + 1]] = [0, 0];
      await frames(3);
    },
    pull() {
      others.delete(index);
      pad.connected = false;
      tell('gamepaddisconnected');
    },
  };
}
