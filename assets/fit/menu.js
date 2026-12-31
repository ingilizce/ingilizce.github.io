/**
 * Opens every page of the menu at several screen sizes, turns every page, opens every card that takes the place of a
 * page, and lists what does not fit. Run it with `pnpm dev` in the console of an empty tab of the same address:
 *
 *   const { menu } = await import('/assets/fit/menu.js'); await menu()
 *
 * `menu({ sizes, languages, progress, only, isPlain })` narrows it down. `only` has the names of menu pages and 'cards',
 * `isPlain` is the menu without the 3D scene. The progress of that browser is not touched. An empty `wrong` is good;
 * `smallest` tells how much the cards had to shrink.
 */
import { SIZES, check, open } from './audit.js';

const PAGES = ['home', 'places', 'words', 'name', 'help', 'fullscreen'];
const wait = (ms) => new Promise((done) => setTimeout(done, ms));
const isShown = (e) => e.getClientRects().length > 0;

/** Somebody who has played a lot: long lines everywhere, promises on the rope and dreams to dream. */
export function richProgress({ situations, keywords, requests }, now = Date.now()) {
  const known = (box) => ({ box, seen: 9, missed: 2, lastSeen: 0 });
  const list = (items, count, boxOf) => Object.fromEntries(items.slice(0, count).map(({ id }, i) => [id, known(boxOf(i))]));
  return {
    version: 3,
    phrases: list(situations.flatMap((one) => one.phrases), 30, (i) => i % 6),
    keywords: list(keywords, keywords.length - 2, (i) => i % 6),
    situations: Object.fromEntries(situations.map(({ id }, i) => [id, { played: 5, best: ['bad', 'okay', 'great'][i % 3] }])),
    diary: Object.fromEntries(requests.map(({ id }, i) => [`promise-${id}`, { times: 1, last: ['firm', 'loose', 'moved'][i % 3], at: now }])),
  };
}

/** What there is, from the files of the game. */
export async function load(view) {
  const get = view.eval('(path) => import(path)');
  const { roadmap, folk, keywords, findSituation } = await get('/src/game/content.ts');
  const { requests } = await get('/src/game/promises.ts');
  return {
    situations: roadmap.tracks.flatMap(({ stops }) => stops).filter(({ situation }) => situation).map(({ situation }) => findSituation(situation)),
    keywords,
    folk,
    requests,
    errands: await get('/src/game/errands.ts'),
    messages: await get('/src/game/messages.ts'),
    overheard: await get('/src/game/overhear.ts'),
    calls: await get('/src/game/calls.ts'),
    strolls: await get('/src/game/stroll.ts'),
  };
}

/** What happens when the graphics card gives up. It takes a few seconds. */
export async function loseForest(view, useWorld) {
  view.document.querySelector('.world canvas').getContext('webgl2').getExtension('WEBGL_lose_context').loseContext();
  for (let i = 0; i < 50 && !useWorld.getState().hasFailed; i++) await wait(100);
  if (!useWorld.getState().hasFailed || view.document.querySelector('.world canvas')) throw new Error('The forest is still there');
}

/** Every card one can meet in the menu, step by step. Each step sets the stores and says what it is. */
function* cards(stores, content) {
  const { useWorld, useWords, useErrands, useMessages, usePromises, useOverhear, useCalls, useStroll, useGame } = stores;
  const keep = useGame.getState().progress;
  const reset = () => {
    useErrands.setState({ errand: null, away: [], isFull: false });
    useMessages.setState({ message: null, away: [] });
    usePromises.setState({ fetched: null });
    useStroll.setState({ now: null });
    useOverhear.setState({ now: null });
    useCalls.setState({ now: null });
    useWorld.setState({ talk: null });
    useWords.setState({ find: null, practice: null });
    useGame.setState({ progress: keep });
  };
  for (const { id } of content.folk) {
    for (let line = 0; line < 4 && (line === 0 || useWorld.getState().talk); line++) {
      useWorld.getState().talkTo(id);
      if (useWorld.getState().talk) yield ['places', `chat with ${id}`];
    }
    reset();
  }
  for (const { id } of content.errands.errands) {
    const errand = { id, step: 'offered', options: [], answer: null };
    useErrands.setState({ errand });
    yield ['places', `errand ${id} offered`];
    useErrands.getState().accept();
    useErrands.getState().deliver();
    yield ['places', `errand ${id} asked`];
    const asked = useErrands.getState().errand;
    for (const text of asked.options) {
      useErrands.setState({ errand: asked });
      useErrands.getState().answer(text);
      yield ['places', `errand ${id} answered`];
    }
    reset();
  }
  for (const { id } of content.messages.messages) {
    useMessages.setState({ message: { id, step: 'offered', options: [], answer: null } });
    yield ['places', `message ${id} offered`];
    useMessages.getState().accept();
    useMessages.getState().deliver();
    yield ['places', `message ${id} asked`];
    yield ['places', `message ${id} asked again`, '.message-again'];
    const { message } = useMessages.getState();
    for (const arrival of message.options) {
      useMessages.setState({ message });
      useMessages.getState().answer(arrival);
      yield ['places', `message ${id} ${arrival}`];
    }
    reset();
  }
  for (const { id } of content.requests)
    for (const step of ['handed', 'given']) {
      usePromises.setState({ fetched: { id, step } });
      yield ['places', `promise ${id} ${step}`];
      reset();
    }
  for (const { id: place } of content.overheard.overheard.places)
    for (const { id: scene, lines } of content.overheard.scenesAt(place)) {
      const now = { scene, spot: null, step: 'listen', line: lines.length - 1, isPlaying: false, isSilent: true, isRead: true, isKnown: true, question: 0, options: [0, 1, 2], answer: null, missed: 1 };
      useOverhear.setState({ now });
      yield ['places', `overhear ${scene} read`];
      for (const question of [0, 1])
        for (const answer of [null, 0, 1, 2]) {
          useOverhear.setState({ now: { ...now, step: 'ask', question, answer } });
          yield ['places', `overhear ${scene} question ${question} answer ${answer}`];
        }
      useOverhear.setState({ now: { ...now, step: 'end' } });
      yield ['places', `overhear ${scene} end`];
      reset();
    }
  for (const { id: call } of content.calls.calls) {
    const now = { call, isThere: false, step: 'listen', playing: null, isHeard: true, isSilent: false, isKnown: true, shown: [0, 1, 2, 3], options: [0, 1, 2], answer: null };
    for (const isSilent of [false, true]) {
      useCalls.setState({ now: { ...now, isSilent } });
      yield ['places', `call ${call} ${isSilent ? 'silent' : 'heard'}`];
    }
    for (const answer of [null, 0, 1, 2]) {
      useCalls.setState({ now: { ...now, step: 'ask', answer } });
      yield ['places', `call ${call} answer ${answer}`];
    }
    useCalls.setState({ now: { ...now, step: 'end' } });
    yield ['places', `call ${call} end`];
    reset();
  }
  for (const { id } of content.strolls.strolls)
    for (const kind of ['good', 'dull', 'much']) {
      useStroll.setState({ now: { id, talk: null, isThere: false, options: [], isMoving: false, isApart: false } });
      yield ['places', `stroll ${id} offered`];
      useStroll.getState().accept();
      for (let i = 0; i < 12 && useStroll.getState().now?.talk && useStroll.getState().now.talk.step !== 'parted'; i++) {
        yield ['places', `stroll ${id} asked`];
        useStroll.getState().answer(i === 3 ? 'good' : kind);
        yield ['places', `stroll ${id} ${kind}`];
        useStroll.getState().goOn();
      }
      reset();
    }
  for (const { id } of content.keywords) {
    const { [id]: _, ...others } = keep.keywords;
    useGame.setState({ progress: { ...keep, keywords: others } });
    useWords.getState().pickUp(id);
    yield ['words', `leaf ${id} card`];
    useWords.getState().goOn();
    yield ['words', `leaf ${id} puzzle`];
    const { pieces } = useWords.getState().find;
    for (let i = 0; i < 40 && useWords.getState().find.placed < 20 && !useGame.getState().progress.keywords[id]; i++) useWords.getState().place(pieces[i % pieces.length]);
    yield ['words', `leaf ${id} kept`];
    reset();
  }
  if (Object.keys(keep.keywords).length)
    for (let i = 0; i < 24; i++) {
      useWords.getState().practise(content.folk[i % content.folk.length].id);
      yield ['words', 'practice asked'];
      const { options } = useWords.getState().practice;
      useWords.getState().answer(options[i % options.length]);
      yield ['words', `practice answered`];
    }
  reset();
}

export async function menu({ sizes = Object.keys(SIZES), languages = [false, true], progress = ['empty', 'rich'], only = [...PAGES, 'cards'], isPlain = false } = {}) {
  const wrong = {};
  const smallest = {};
  let seen = 0;
  for (const size of sizes)
    for (const turkish of languages) {
      const { view, stores } = await open(SIZES[size], turkish);
      const page = view.document;
      const content = await load(view);
      const { useGame, useMenu, useWorld } = stores;
      // As when the graphics card gives up: the forest goes, and pictures take its place.
      if (isPlain) await loseForest(view, useWorld);
      else useWorld.getState().enter();
      const note = async (part) => {
        // Without the dialog, `check` would look at the page behind it.
        for (let i = 0; i < 50 && !page.querySelector('.menu[open]'); i++) await wait(20);
        if (!page.querySelector('.menu[open]')) throw new Error(`The menu is not open: ${part}`);
        seen++;
        const card = page.querySelector('.menu-card');
        const fit = Number(card?.dataset.fit ?? 1);
        if (fit < 1) smallest[`${size}${turkish ? ' tr' : ''} | ${part}`] = fit;
        // The last touch comes just before the picture is drawn, so only what is still wrong after that counts.
        if (check(view).length) await new Promise((done) => view.requestAnimationFrame(() => view.requestAnimationFrame(done)));
        for (const one of check(view)) (wrong[`${size}${turkish ? ' tr' : ''} | ${part}`] ??= []).push(one);
      };
      /** From where it is to the end, through all sections. */
      const turnAll = async (part) => {
        for (let i = 0; i < 60; i++) {
          await wait(20);
          await note(`${part} ${page.querySelector('.menu-tab[aria-current=true]')?.innerText ?? ''} ${page.querySelector('.page-turner p')?.innerText ?? ''}`);
          const on = page.querySelector('.menu [data-turn="on"]:not([aria-disabled=true])');
          if (!on || !isShown(on)) return;
          on.click();
        }
        (wrong[`${size} | ${part}`] ??= []).push('has no last page');
      };
      for (const kind of progress) {
        const saved = kind === 'rich' ? richProgress(content) : { version: 3, phrases: {}, keywords: {}, situations: {}, diary: {} };
        useGame.setState({ progress: saved });
        stores.useName.getState().setName(kind === 'rich' ? 'Abdurrahmangazi' : '');
        for (const name of PAGES.filter((one) => only.includes(one))) {
          // With the longest list: something in your hands as well
          if (name === 'places' && kind === 'rich') stores.useErrands.setState({ errand: { id: content.errands.errands[0].id, step: 'carried', options: [], answer: null } });
          useMenu.getState().open(name);
          await turnAll(`${kind} ${name}`);
          if (name === 'places') {
            stores.useErrands.setState({ errand: null });
            await wait(20);
            const buttons = [...page.querySelectorAll('.pages .menu-item')].filter(isShown);
            buttons.at(-1).click();
            await wait(20);
            await note(`${kind} places start from zero`);
          }
          useMenu.getState().close();
          await wait(20);
        }
        if (!only.includes('cards') || kind === 'empty') continue;
        for (const [name, part, press] of cards(stores, content)) {
          if (useMenu.getState().page !== name) {
            // Opening a page ends whatever goes on, so open it first and then go on.
            const now = Object.fromEntries(['useErrands', 'useMessages', 'usePromises', 'useStroll', 'useOverhear', 'useCalls', 'useWords'].map((one) => [one, stores[one].getState()]));
            const { talk } = useWorld.getState();
            useMenu.getState().open(name);
            await wait(60);
            for (const [one, state] of Object.entries(now)) stores[one].setState(state);
            useWorld.setState({ talk });
          }
          await wait(12);
          if (press) page.querySelector(`.menu-card ${press}`)?.click();
          await wait(12);
          if (!page.querySelector('.menu-card')) (wrong[`${size} | ${part}`] ??= []).push('did not open');
          await note(part);
        }
        useMenu.getState().close();
      }
      // In a meeting and before it, the first page has other things on it.
      if (only.includes('home'))
        for (const screen of ['briefing', 'meeting']) {
          useGame.getState().openBriefing('meeting-disagree', 'talk');
          if (screen === 'meeting') useGame.getState().start();
          await wait(40);
          useMenu.getState().open();
          await wait(20);
          await note(`home in the ${screen}`);
          useMenu.getState().close();
        }
    }
  return { seen, wrong, smallest };
}
