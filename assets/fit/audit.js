/**
 * Plays the game at several screen sizes and lists what does not fit: anything that scrolls, sticks out of the window or
 * lies under something else. Nothing in the game may scroll. Run it with `pnpm dev` in the console of an empty tab of
 * the same address:
 *
 *   const { audit } = await import('/assets/fit/audit.js'); await audit()
 *
 * `audit({ sizes, languages, only, plays })` narrows it down, `pad: true` lays everything out for a gamepad, and an object given as `found` fills up while it runs. The progress of that browser is not touched.
 */
export const SIZES = {
  tv: [1920, 1080], hd: [1280, 720], laptop: [1440, 789], small: [1024, 640], tablet: [820, 1180], deck: [1280, 800],
  phone: [390, 844], little: [360, 640], side: [844, 390], short: [667, 375],
};
const ALL = ['meeting-disagree', 'greetings', 'small-talk'];
const MODES = ['talk', 'story', 'dream', 'floor', 'trade'];
/** The launch and the dream belong to the meeting only. */
const SITUATIONS = { talk: ALL, story: ['meeting-disagree'], dream: ['meeting-disagree'], floor: ALL, trade: ['meeting-disagree', 'small-talk'] };
const wait = (ms) => new Promise((done) => setTimeout(done, ms));

/** What is wrong with the picture now. */
export function check(view) {
  const { document: page, innerWidth: w, innerHeight: h } = view;
  const wrong = [];
  // Where things come to rest is what counts.
  for (const one of page.getAnimations()) if (one.effect?.getComputedTiming().endTime !== Infinity) one.finish();
  const root = page.scrollingElement;
  if (root.scrollHeight > h + 1) wrong.push(`page scrolls by ${root.scrollHeight - h}`);
  if (root.scrollWidth > w + 1) wrong.push(`page is ${root.scrollWidth - w} too wide`);
  const scope = page.querySelector('dialog[open]') ?? page.querySelector('.page');
  const line = page.querySelector('.pad-line')?.getBoundingClientRect();
  const nameOf = (e) => `${e.tagName.toLowerCase()}.${String(e.className?.baseVal ?? e.className).split(' ').join('.')}`;
  for (const e of [scope, ...scope.querySelectorAll('*')]) {
    if (e.closest('.sr-only, .loading, svg, canvas, .tile--flying') || !e.getClientRects().length) continue;
    const style = view.getComputedStyle(e);
    if (style.visibility === 'hidden' || (e.closest('.world') && e.querySelector('canvas')) || (style.position === 'absolute' && style.clipPath !== 'none')) continue;
    const over = e.scrollHeight - e.clientHeight;
    if (over > 1 && e.clientHeight && style.overflowY !== 'visible') wrong.push(`${nameOf(e)} ${style.overflowY === 'hidden' ? 'cuts off' : 'scrolls by'} ${over}`);
    const isWords = [...e.childNodes].some((n) => n.nodeType === 3 && n.data.trim());
    if (!isWords && !e.matches('button, input')) continue;
    const box = e.getBoundingClientRect();
    if (box.width < 2) continue;
    if (box.left < -1 || box.top < -1 || box.right > w + 1 || box.bottom > h + 1) wrong.push(`${nameOf(e)} sticks out: ${Math.round(box.left)},${Math.round(box.top)} to ${Math.round(box.right)},${Math.round(box.bottom)}`);
    if (line?.height && !e.closest('.pad-line, .world') && scope.contains(e) && box.bottom > line.top + 1 && box.top < line.bottom && box.right > line.left && box.left < line.right) wrong.push(`${nameOf(e)} lies under the hints by ${Math.round(box.bottom - line.top)}`);
    if (e.scrollWidth > e.clientWidth + 2 && style.overflowX !== 'visible' && e.clientWidth) wrong.push(`${nameOf(e)} is too narrow for its words`);
  }
  return wrong;
}

export async function open([width, height], turkish = false, pad = false) {
  const frame = document.createElement('iframe');
  frame.style.cssText = `position:fixed;top:0;left:0;border:0;width:${width}px;height:${height}px`;
  frame.src = '/';
  document.body.append(frame);
  await new Promise((done) => (frame.onload = done));
  const view = frame.contentWindow;
  // A store of its own, so that nobody's progress is lost, and a clock that makes no one wait.
  const kept = new Map([['ingilizce.turkish', String(turkish)]]);
  Object.defineProperty(view, 'localStorage', { value: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) } });
  const stores = {};
  const load = view.eval('(path) => import(path)');
  for (const name of ['game', 'world', 'words', 'menu', 'name', 'overhear', 'calls', 'errands', 'promises', 'messages', 'stroll'])
    Object.assign(stores, await load(`/src/stores/${name}.ts`));
  for (let i = 0; i < 100 && !stores.useWorld.getState().isReady; i++) await wait(100);
  await view.document.fonts.ready;
  if (pad) {
    const { plugIn } = await import('/assets/fit/fake-pad.js');
    await plugIn(view).press('up');
  }
  const tick = view.performance.now.bind(view.performance);
  let ahead = 0;
  view.performance.now = () => tick() + (ahead += 500);
  return { view, stores, wait };
}

const drawn = (view) => new Promise((done) => view.requestAnimationFrame(() => view.requestAnimationFrame(done)));

const isShown = (e) => e.getClientRects().length > 0 && e.checkVisibility({ visibilityProperty: true });

/** Presses random buttons of a conversation until it is over. */
async function play({ view, stores }, see) {
  const { useGame } = stores;
  const page = view.document;
  for (let i = 0; i < 160; i++) {
    await wait(12);
    await see();
    if (useGame.getState().screen === 'result') return;
    const input = page.querySelector('.panel input[type=text], .panel textarea');
    if (input && isShown(input) && !input.disabled && Math.random() < 0.6) {
      useGame.getState().recall('I am agree with you because of this reason, but we need more time for it.');
      continue;
    }
    const buttons = [...page.querySelectorAll('.panel button:not([aria-disabled=true]):not(:disabled):not(.mic)')].filter(isShown);
    if (!buttons.length) continue;
    buttons[Math.floor(Math.random() * buttons.length)].click();
  }
}

export async function audit({ sizes = Object.keys(SIZES), languages = [false, true], only = MODES, plays = 2, pad = false, found = {} } = {}) {
  const run = async (size, turkish) => {
      const game = await open(SIZES[size], turkish, pad);
      const { useGame } = game.stores;
      const fits = (found[`${size}${turkish ? ' tr' : ''} | smallest words and most pages`] = {});
      for (const mode of only)
        for (const situation of SITUATIONS[mode])
          for (let n = 0; n < plays; n++) {
            const see = async () => {
              const { screen, rounds, index, feedback } = useGame.getState();
              const part = `${mode} ${screen}${screen === 'meeting' ? ` ${rounds[index]?.kind ?? ''}${feedback ? ' answered' : ''}` : ''}`;
              const panel = game.view.document.querySelector('.panel');
              const now = { fit: Math.min(1, ...[panel, ...(panel?.querySelectorAll('[data-fit]') ?? [])].filter((e) => e?.dataset.fit && e.getClientRects().length).map((e) => Number(e.dataset.fit))), pages: Number(panel?.querySelector('.page-turner p')?.innerText.split('/')[1] ?? 1) };
              const before = (fits[part] ??= { fit: 1, pages: 1 });
              if (now.fit < before.fit) (found.worst ??= {})[`${size} ${part}`] = `${now.fit} ${panel.innerText.replace(/\s+/g, ' ').slice(0, 700)}`;
              fits[part] = { fit: Math.min(before.fit, now.fit), pages: Math.max(before.pages, now.pages) };
              let wrong = check(game.view);
              // The last touch comes just before the picture is drawn, so only what is still wrong after that counts.
              if (wrong.length) {
                await drawn(game.view);
                const still = check(game.view);
                for (const one of wrong) if (!still.includes(one)) found.passing = (found.passing ?? 0) + 1;
                wrong = still;
              }
              for (const one of wrong) {
                const key = `${size}${turkish ? ' tr' : ''} | ${part} | ${one.replace(/-?\d+/g, '#')}`;
                found[key] ??= { times: 0, example: one, text: panel?.innerText.slice(0, 160) };
                found[key].times++;
              }
            };
            useGame.getState().openMap();
            useGame.getState().openBriefing(situation, mode);
            await wait(30);
            await see();
            if (useGame.getState().screen !== 'briefing') throw new Error(`${mode} of ${situation} does not open`);
            useGame.getState().start();
            await play(game, see);
            await wait(30);
            await see();
          }
      found[`${size}${turkish ? ' tr' : ''} | smallest words and most pages`] = Object.fromEntries(Object.entries(fits).filter(([, { fit, pages }]) => fit < 1 || pages > 1).map(([part, { fit, pages }]) => [part, `${fit} ${pages}`]));
      game.view.frameElement.remove();
  };
  // Three at a time: they mostly wait.
  const jobs = sizes.flatMap((size) => languages.map((turkish) => [size, turkish]));
  await Promise.all([0, 1, 2].map(async () => {
    for (let job; (job = jobs.shift()); ) await run(...job);
  }));
  return found;
}

/** The same in few lines: how often each thing is wrong, by size. */
export const brief = ({ worst, passing, ...found }) => Object.entries(found).map(([key, one]) => (one.times ? `${one.times}x ${key} (${one.example.match(/-?\d+/g)?.join(' ') ?? ''})` : `${key}: ${JSON.stringify(one)}`));

/** Goes on in a meeting until a round of this kind stands on the screen; `answered` shows what came of it. */
export async function goTo({ view, stores }, situation, mode, kind, answered = false) {
  const { useGame } = stores;
  for (let tries = 0; tries < 12; tries++) {
    useGame.getState().openMap();
    useGame.getState().openBriefing(situation, mode);
    if (kind === 'briefing') return;
    useGame.getState().start();
    for (let i = 0; i < 60 && useGame.getState().screen === 'meeting'; i++) {
      const s = useGame.getState();
      const r = s.rounds[s.index];
      const isHere = r?.kind === kind;
      if (isHere && !answered) return;
      if (s.trade || s.floor) {
        if (kind === (s.trade ? 'trade' : 'floor') && i > 3) return;
        const button = [...view.document.querySelectorAll('.panel .choice, .panel .primary')].filter(isShown);
        button[Math.floor(Math.random() * button.length)]?.click();
        await wait(20);
        continue;
      }
      if (r.kind === 'build') s.placeTile(r.tiles[0].id), s.say();
      else if (r.kind === 'tune') s.toggle(r.sentence.find((one) => one.id)?.id), s.say();
      else if (r.kind === 'ask') s.commit(r.commitments[0].id);
      else if (r.options) s.choose(r.options[Math.floor(Math.random() * r.options.length)].id);
      else s.giveUp();
      if (isHere) return;
      useGame.getState().next();
    }
    if (kind === 'result') return;
  }
}
