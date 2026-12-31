/**
 * Puts everything that can stand over the forest on the screen, with all of its texts, and lists what does not fit:
 * anything that scrolls, is cut off, sticks out of the window or lies on something else. Run it with `pnpm dev` in the
 * console of an empty tab of the same address (a page that does not exist will do):
 *
 *   const { audit } = await import('/assets/fit/forest.js'); await audit({ sizes: ['phone'] })
 *
 * One size in one language takes about half a minute. `only` narrows it down to some of `PARTS`. Sizes in `TOUCH` are
 * played with a finger; `touch` overrides that. `isPlain` leaves the wood away, as while it is
 * loading. The progress of that browser is not touched.
 */
import { SIZES, check, open } from './audit.js';

const TOUCH = ['phone', 'little', 'side', 'short', 'tablet'];

/** An iframe has the pointer of the computer. This makes the page believe in another one. */
function setPointer(view, isTouch) {
  const swap = (text) => text.replaceAll('(pointer: coarse)', isTouch ? '(min-width: 0px)' : '(max-width: 0px)').replaceAll('(pointer: fine)', isTouch ? '(max-width: 0px)' : '(min-width: 0px)');
  const walk = (rules) => {
    for (const rule of rules) {
      if (rule.media) rule.media.mediaText = swap(rule.media.mediaText);
      if (rule.cssRules) walk(rule.cssRules);
    }
  };
  for (const sheet of view.document.styleSheets) walk(sheet.cssRules);
  const match = view.matchMedia.bind(view);
  view.matchMedia = (query) => match(swap(query));
}

/** The game in the forest, with a scene that no longer decides who is near. */
export async function forest(size = 'hd', turkish = false, touch = TOUCH.includes(size)) {
  const game = await open(SIZES[size], turkish);
  const { view, stores } = game;
  setPointer(view, touch);
  const still = view.document.createElement('style');
  still.textContent = '*, *::before, *::after { animation: none !important; transition: none !important }';
  view.document.head.append(still);
  const nothing = () => {};
  stores.useWorld.setState({ setNear: nothing, mode: 'walking' });
  stores.useWords.setState({ pickUp: nothing, letGo: nothing });
  stores.useStroll.setState({ wait: nothing, speak: nothing, steer: nothing });
  // The longest name that is likely.
  stores.useName.setState({ name: 'Abdurrahman' });
  const load = view.eval('(path) => import(path)');
  for (const name of ['gossip', 'spoken']) Object.assign(stores, await load(`/src/stores/${name}.ts`));
  // With voices there are more buttons.
  stores.useSpoken.setState({ canSpeak: true });
  game.content = {};
  for (const name of ['content', 'practice', 'overhear', 'calls', 'errands', 'messages', 'promises', 'stroll', 'gossip']) game.content[name] = await load(`/src/game/${name}.ts`);
  return game;
}

/** Everything as it is on an ordinary walk. */
function clear({ stores, content }) {
  const { useWorld, useWords, useOverhear, useCalls, useErrands, usePromises, useMessages, useStroll, useGame } = stores;
  useOverhear.setState({ now: null });
  useCalls.setState({ now: null });
  useStroll.setState({ now: null });
  useErrands.setState({ errand: null, isFull: false });
  usePromises.setState({ fetched: null });
  useMessages.setState({ message: null });
  useWords.setState({ find: null, practice: null });
  useWorld.setState({ near: null, talk: null });
  const { progress } = useGame.getState();
  const keywords = Object.fromEntries(content.content.keywords.map(({ id }, i) => [id, { box: i % 6, seen: 1, right: 1, missed: 0, lastSeen: 0 }]));
  useGame.setState({ progress: { ...progress, keywords, diary: {} } });
}

/** Every state of each part: a name, and what puts it on the screen. */
export const PARTS = {
  *walk({ stores: { useWorld, useGame }, content: { content, overhear, calls, promises } }) {
    yield ['hint', () => useGame.setState({ progress: { ...useGame.getState().progress, keywords: {} } })];
    for (const near of [...content.folk.map(({ id }) => id), 'meeting', overhear.overheard.spots[0].id, calls.PHONE]) yield [`beside ${near}`, () => useWorld.setState({ near })];
    // Beside a neighbour who has what you have promised to somebody
    for (const { id, from } of promises.requests)
      yield [`beside ${from} with ${id}`, () => {
        const { progress } = useGame.getState();
        useGame.setState({ progress: { ...progress, diary: { [`promise-${id}`]: { times: 1, last: 'firm', at: Date.now() } } } });
        useWorld.setState({ near: from });
      }];
  },
  *talk({ stores: { useWorld, useGossip }, content: { content, gossip, errands, messages } }) {
    const lines = [
      ...content.folk.flatMap(({ id, lines }) => lines.map((line) => [id, line])),
      ...gossip.gossip.flatMap(({ who, lines }) => lines.map(({ say }) => [who, say])),
      ...errands.errands.flatMap(({ from, thanks }) => [[from, thanks.right.say], [from, thanks.wrong.say]]),
      ...messages.messages.filter(({ from }) => !errands.seatOf(from)).flatMap(({ from, later }) => Object.values(later).map(({ say }) => [from, say])),
    ];
    for (const [who, line] of lines)
      yield [`${who}: ${line.en}`, () => {
        useGossip.setState({ chat: { who, lines: [line], asks: false } });
        useWorld.setState({ near: who, talk: { id: who, line: 0 } });
      }];
  },
  *found({ stores: { useWords }, content: { content, practice } }) {
    for (const word of content.keywords) {
      const { parts, decoys } = practice.puzzleOf(word);
      const pieces = [...parts, ...decoys];
      const put = (find) => () => useWords.setState({ find: { word: word.id, pieces, placed: 0, refused: [], place: null, isAgain: false, hasSlipped: false, grown: null, risen: null, ...find } });
      yield [`${word.id} card`, put({ pieces: null })];
      for (let placed = 0; placed < parts.length; placed++) yield [`${word.id} puzzle ${placed}`, put({ placed, refused: decoys })];
      yield [`${word.id} kept`, put({ placed: parts.length, grown: 16, risen: 3 })];
    }
  },
  *practice({ stores: { useWorld, useWords }, content: { content } }) {
    for (const word of content.keywords)
      for (const { who, rivals } of word.uses) {
        const options = [rivals[0], word.id, rivals[1]];
        for (const answer of [null, ...options])
          yield [`${word.id} ${who} ${answer}`, () => {
            useWorld.setState({ near: who });
            useWords.setState({ practice: { word: word.id, who, options, answer, risen: answer === word.id ? 3 : null } });
          }];
      }
  },
  *overhear({ stores: { useWorld, useOverhear }, content: { overhear } }) {
    const { overheard } = overhear;
    for (const { id, place, lines } of overheard.scenes) {
      const spot = overheard.spots.find((one) => one.place === place).id;
      const put = (now) => () => {
        useWorld.setState({ near: spot });
        useOverhear.setState({ now: { scene: id, spot, step: 'listen', line: 0, isPlaying: false, isSilent: false, isRead: false, isKnown: false, question: 0, options: [1, 0, 2], answer: null, missed: 0, ...now } });
      };
      yield [`${id} begins`, put({ line: -1, isPlaying: true })];
      for (let line = 0; line < lines.length; line++) {
        const isKnown = line === lines.length - 1;
        yield [`${id} heard ${line}`, put({ line, isPlaying: !isKnown, isKnown })];
        yield [`${id} silent ${line}`, put({ line, isSilent: true, isKnown })];
        yield [`${id} read ${line}`, put({ line, isPlaying: true, isRead: true })];
      }
      for (const question of [0, 1])
        for (const answer of [null, 0, 1, 2]) yield [`${id} question ${question} answer ${answer}`, put({ step: 'ask', question, answer, isKnown: true, missed: answer ? 1 : 0 })];
      for (const missed of [0, 1]) yield [`${id} end ${missed}`, put({ step: 'end', line: -1, isKnown: true, missed })];
    }
  },
  *call({ stores: { useWorld, useCalls }, content: { calls } }) {
    for (const call of calls.calls) {
      const all = calls.wordsOf(call).map((_, place) => place);
      const put = (now) => () => {
        useWorld.setState({ near: calls.PHONE });
        useCalls.setState({ now: { call: call.id, isThere: true, step: 'listen', playing: null, isHeard: true, isSilent: false, isKnown: true, shown: [], options: [1, 0, 2], answer: null, ...now } });
      };
      yield [`${call.id} rings`, put({ playing: 'fast', isHeard: false, isKnown: false })];
      yield [`${call.id} covered`, put({})];
      yield [`${call.id} uncovered`, put({ shown: all })];
      yield [`${call.id} silent`, put({ isSilent: true })];
      yield [`${call.id} silent uncovered`, put({ isSilent: true, shown: all })];
      for (const answer of [null, 0, 1, 2]) yield [`${call.id} answer ${answer}`, put({ step: 'ask', answer })];
      yield [`${call.id} end`, put({ step: 'end' })];
    }
  },
  *errand({ stores: { useWorld, useErrands }, content: { errands } }) {
    for (const errand of errands.errands) {
      const all = errands.answersFor(errand).map(({ text }) => text);
      const put = (near, one) => () => {
        useWorld.setState({ near });
        useErrands.setState({ errand: { id: errand.id, step: 'asked', options: [], answer: null, ...one } });
      };
      const there = errands.spotOf(errand.to);
      yield [`${errand.id} offered`, put(errand.from, { step: 'offered' })];
      yield [`${errand.id} carried`, put(null, { step: 'carried' })];
      yield [`${errand.id} carried past ${errand.from}`, put(errand.from, { step: 'carried' })];
      yield [`${errand.id} arrives`, put(there, { step: 'carried' })];
      for (let wrong = 1; wrong < all.length; wrong++) yield [`${errand.id} asked ${wrong}`, put(there, { options: [all[wrong], all[0], all[(wrong % (all.length - 1)) + 1]] })];
      for (const answer of all) yield [`${errand.id} answered: ${answer}`, put(there, { step: 'answered', options: all.slice(0, 3), answer })];
    }
  },
  *message({ view, stores: { useWorld, useMessages }, content: { messages, errands } }) {
    for (const message of messages.messages) {
      const put = (near, one) => () => {
        useWorld.setState({ near });
        useMessages.setState({ message: { id: message.id, step: 'asked', options: ['soft', 'whole', 'slip', 'raw'], answer: null, ...one } });
      };
      const there = errands.spotOf(message.to);
      const again = () => view.document.querySelector('.message-again').click();
      if (!errands.seatOf(message.from)) yield [`${message.id} offered`, put(message.from, { step: 'offered' })];
      yield [`${message.id} carried`, put(null, { step: 'carried' })];
      yield [`${message.id} carried and read`, again];
      yield [`${message.id} arrives`, put(there, { step: 'carried' })];
      yield [`${message.id} asked`, put(there, {})];
      yield [`${message.id} asked and read`, again];
      for (const answer of messages.ARRIVALS) yield [`${message.id} answered ${answer}`, put(there, { step: 'answered', answer })];
    }
  },
  *promise({ stores: { useWorld, usePromises }, content: { promises } }) {
    for (const { id, from } of promises.requests) {
      const put = (near, step) => () => {
        useWorld.setState({ near });
        usePromises.setState({ fetched: { id, step } });
      };
      yield [`${id} handed`, put(from, 'handed')];
      yield [`${id} carried`, put(null, 'carried')];
      yield [`${id} arrives`, put('meeting', 'carried')];
      yield [`${id} given`, put('meeting', 'given')];
    }
  },
  *stroll({ stores: { useWorld, useStroll }, content: { stroll } }) {
    const { KINDS } = stroll;
    for (const { id, who, turns } of stroll.strolls) {
      const put = (talk, more) => () => {
        useWorld.setState({ near: who });
        useStroll.setState({ now: { id, isThere: true, options: ['much', 'good', 'dull'], isMoving: false, isApart: false, talk: talk && { id, said: [], step: 'asked', isEarly: false, exit: null, ...talk }, ...more } });
      };
      yield [`${id} offered`, put(null)];
      yield [`${id} starts`, put({ step: 'starting' }, { isMoving: true })];
      for (let turn = 0; turn < turns.length; turn++)
        for (const before of turn ? ['good', 'dull'] : ['good']) {
          const said = Array(turn).fill(before);
          yield [`${id} turn ${turn} after ${before}`, put({ said })];
          for (const kind of KINDS) {
            yield [`${id} turn ${turn} after ${before} ${kind}`, put({ said: [...said, kind], step: 'answered' })];
            yield [`${id} turn ${turn} after ${before} ${kind} apart`, put({ said: [...said, kind], step: 'answered' }, { isApart: true })];
            yield [`${id} turn ${turn} after ${before} ${kind} moving`, put({ said: [...said, kind], step: 'answered' }, { isMoving: true })];
          }
        }
      for (const isEarly of [false, true]) yield [`${id} leaving ${isEarly ? 'early' : 'there'}`, put({ said: Array(turns.length).fill('good'), step: 'leaving', isEarly })];
      for (const kind of KINDS) for (const exit of KINDS) yield [`${id} bye after ${kind} ${exit}`, put({ said: Array(turns.length).fill(kind), step: 'parted', exit })];
    }
  },
  *title({ view, stores: { useWorld, useName }, wait }) {
    const press = (query) => view.document.querySelector(query).click();
    const title = (hasFailed) => async () => {
      // A new one each time, not the name tag that may still be there.
      useWorld.setState({ mode: 'walking', hasFailed: false });
      await wait(30);
      useName.setState({ name: '', isAsked: false });
      useWorld.setState({ mode: 'opening', hasFailed });
    };
    for (const hasFailed of [false, true]) {
      const where = hasFailed ? ' without WebGL' : '';
      yield [`title${where}`, title(hasFailed)];
      yield [`name tag${where}`, () => press('.opening .primary')];
      yield [`name tag with a wrong name${where}`, async () => {
        view.document.querySelector('.name-tag input').focus();
        press('.name-form .primary');
      }];
    }
  },
};

const BOXES = '.brand, .tools, .places-button, .carried, .rack, .stick, .opening, .walk-hint, .walk .act, .speech > .bubble, .practice > .bubble, .practice button, .page-turner';

/** Words that come out of their bubble or button. */
const spills = (view) =>
  [...view.document.querySelectorAll('.opening, .bubble, .practice button, .carried button')]
    .filter((one) => one.checkVisibility() && view.getComputedStyle(one).display !== 'contents' && one.clientHeight && one.scrollHeight - one.clientHeight > 1)
    .map((one) => `${one.className || one.tagName} spills ${one.scrollHeight - one.clientHeight}`);

/** Parts that lie on each other. */
export function overlaps(view) {
  const boxes = [...view.document.querySelectorAll(BOXES)].filter((one) => one.checkVisibility({ visibilityProperty: true })).map((one) => ({ one, at: one.getBoundingClientRect() }));
  const wrong = [];
  boxes.forEach(({ one, at }, i) => {
    for (const { one: other, at: there } of boxes.slice(i + 1)) {
      if (one.contains(other) || other.contains(one)) continue;
      const [x, y] = [Math.min(at.right, there.right) - Math.max(at.left, there.left), Math.min(at.bottom, there.bottom) - Math.max(at.top, there.top)];
      if (x > 1 && y > 1) wrong.push(`${one.className || one.tagName} lies on ${other.className || other.tagName} by ${Math.round(x)} x ${Math.round(y)}`);
    }
  });
  return wrong;
}

/** Until React has drawn it and the page has been laid out. */
const settled = (view) => new Promise((done) => {
  const late = setTimeout(done, 80);
  view.requestAnimationFrame(() => view.requestAnimationFrame(() => (clearTimeout(late), done())));
});

export async function audit({ sizes = Object.keys(SIZES), languages = [false, true], only = Object.keys(PARTS), touch, isPlain = false, see } = {}) {
  const found = {};
  for (const size of sizes)
    for (const turkish of languages) {
      const game = await forest(size, turkish, touch);
      const { view } = game;
      const began = performance.now();
      let count = 0;
      /** The most of the height that a card takes, the smallest words, and the most pages, for each part. */
      const most = {};
      for (const part of only) {
        const sum = (most[part] = { high: 0, words: 99, pages: 1, paged: 0 });
        clear(game);
        for (const [name, put] of PARTS[part](game)) {
          if (!name.endsWith('and read') && part !== 'title') clear(game);
          await put();
          if (isPlain) view.document.querySelector('.page--wooden')?.classList.remove('page--wooden');
          await settled(view);
          count++;
          const card = view.document.querySelector('.speech > *, .opening');
          if (card) {
            const boxes = [...card.children, card].map((one) => one.getBoundingClientRect()).filter(({ height }) => height);
            const high = Math.round(((view.innerHeight - Math.min(...boxes.map(({ top }) => top))) / view.innerHeight) * 100);
            if (high > sum.high) Object.assign(sum, { high, highest: name });
            for (const one of card.querySelectorAll('p, .flip, .word-choice, dd, li')) if (one.checkVisibility() && !one.closest('.sr-only')) sum.words = Math.min(sum.words, parseFloat(view.getComputedStyle(one).fontSize) * Number(one.closest('[data-fit]')?.dataset.fit ?? 1));
          }
          const pages = Number(view.document.querySelector('.page-turner p')?.innerText.split('/').at(-1) ?? 1);
          if (pages > 1) sum.paged++;
          sum.pages = Math.max(sum.pages, pages);
          for (const one of [...check(view), ...spills(view), ...overlaps(view)]) {
            const key = `${size}${turkish ? ' tr' : ''} | ${part} | ${one.replace(/-?\d+/g, '#')}`;
            found[key] ??= { times: 0, example: one, state: name };
            found[key].times++;
          }
          see?.({ size, turkish, part, name, view });
        }
      }
      found[`${size}${turkish ? ' tr' : ''} | seen`] = { count, seconds: Math.round((performance.now() - began) / 1000), most };
    }
  return found;
}

/** What the scene keeps for itself: where the rabbit is, where the camera looks. */
async function sceneOf(view) {
  const url = view.performance.getEntriesByType('resource').find(({ name }) => /deps\/@react-three_fiber\.js/.test(name)).name;
  const { _roots } = await view.eval('(url) => import(url)')(url);
  const root = _roots.get(view.document.querySelector('canvas'));
  const find = (fiber) => fiber && (fiber.memoizedProps?.live ?? find(fiber.child) ?? find(fiber.sibling));
  return { live: find(root.fiber.current), state: root.store.getState() };
}

/** Puts the rabbit beside whoever is near, as far away as one can be for a talk. */
async function stand({ view, stores }, live) {
  const load = view.eval('(path) => import(path)');
  const [{ findPath, heightAt }, { placeOf }, { overheard }, { stand: phone }, { folk }, { default: forest }] = await Promise.all(
    ['scenes/walk.ts', 'scenes/Neighbour.tsx', 'game/overhear.ts', 'game/calls.ts', 'game/content.ts', 'scenes/forest.json'].map((path) => load(`/src/${path}`)));
  const { near } = stores.useWorld.getState();
  const one = folk.find(({ id }) => id === near);
  const [x, z] = overheard.spots.find(({ id }) => id === near)?.at ?? (near === 'meeting' ? forest.clearing : near ? phone : forest.spawn);
  const [there, reach] = one ? [placeOf(one.animal), one.animal === 'frog' ? 3.5 : 1.5] : [{ x, z }, near === 'meeting' ? 2.2 : 0.1];
  let at = { x: live.you.at.x, z: live.you.at.z };
  for (const to of findPath(at, there)) {
    const steps = Math.ceil(Math.hypot(to.x - at.x, to.z - at.z) / 0.05);
    const from = at;
    for (let i = 0; i <= steps && Math.hypot(at.x - there.x, at.z - there.z) > reach; i++) at = { x: from.x + ((to.x - from.x) * i) / steps, z: from.z + ((to.z - from.z) * i) / steps };
  }
  live.you.at.set(at.x, heightAt(at.x, at.z), at.z);
}

/**
 * Shows one state and leaves it there, to look at: `await show('phone', 'message', /asked$/)`. The rabbit stands where it
 * would. Says where on the screen the faces are, as shares of its width and height, and what covers them.
 */
export async function show(size, part, name = /./, { turkish = false, touch, still = part !== 'stroll' } = {}) {
  const game = await forest(size, turkish, touch);
  window.game = game;
  clear(game);
  let shown = null;
  for (const [one, put] of PARTS[part](game)) {
    const isIt = name.test(one);
    if (!isIt && part !== 'title' && !one.includes('asked') && !one.includes('carried')) continue;
    if (!one.endsWith('and read') && part !== 'title') clear(game);
    await put();
    await settled(game.view);
    if (isIt) {
      shown = one;
      break;
    }
  }
  const { view } = game;
  if (part === 'title' || !view.document.querySelector('canvas')) return { shown };
  const { live, state } = await sceneOf(view);
  await stand(game, live);
  // Without movement everything is where it will be, at once.
  live.still = still;
  for (let left = still ? 12 : 90; left > 0; left--) {
    live.awakeUntil = live.now + 5;
    state.invalidate();
    await settled(view);
  }
  const { x, y, z } = live.partner ?? live.company ?? live.you.head;
  const heads = { you: live.you.head, them: { x, y: y ?? live.you.at.y + 0.8, z } };
  const faces = {};
  for (const [who, head] of Object.entries(heads)) {
    const on = live.you.head.clone().set(head.x, head.y, head.z).project(state.camera);
    const [left, top] = [(on.x + 1) / 2, (1 - on.y) / 2];
    const over = view.document.elementFromPoint(left * view.innerWidth, top * view.innerHeight);
    faces[who] = `${left.toFixed(2)} ${top.toFixed(2)}${left < 0.03 || left > 0.97 || top < 0.03 || top > 0.97 ? ' OUT' : over?.closest('.bubble, .practice button, .act, .tool, .brand, .places-button') ? ' COVERED' : ''}`;
  }
  return { shown, ...faces };
}
