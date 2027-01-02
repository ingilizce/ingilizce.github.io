# AGENTS.md

Interactive 3D website for the `ingilizce` GitHub organization, served at https://ingilizce.github.io/.

**Goal: pragmatic English for adults.** The learner speaks Turkish, had English at school (about intermediate) and wants to do well at work, and later to follow films comfortably. The name is "Pragmatik İngilizce". It is not for children or beginners, and not only for software people.

## Current state

- Three situations are playable, each with 12 phrases, about 4 per round of play: "Disagree politely in a meeting", "Greet people and introduce yourself" and "Make small talk". The other stops on the roadmap are placeholders.
- The table in the forest opens the first playable stop on the roadmap (the meeting). The other situations open from "Places". All use the same three people, because the table is drawn once with one cast; a test checks this.
- Each phrase is met four ways: **decode** (what do they really mean?), **build** (put the pieces in order), **reply** (choose a line and live with the consequence) and, once it is known (box 3), **recall** (type it from memory) instead of build.
- **Read the room**: two rounds in every practice meeting show one message in three tones, all good English; which one fits depends on the listener (Victor: short, Helen: a reason, Maya: her idea first) and on the stakes. A poor fit costs a mood but is never a miss.
- **Repair**: after a bad spoken answer, at most twice per meeting, you may save the moment. It brings back the mood, not the phrase.
- **The launch meeting** (`mode: 'story'`): one branching meeting whose ending stays on the rope in the forest. **The dream** (`mode: 'dream'`): the rudest reply is right; open once a situation has been played.
- **Ask first** and **Soften or sharpen** take turns as the one extra round of a practice meeting (`src/game/extra.ts`). In the first, somebody wants a promise and says it vaguely; you may ask two questions before you choose one of three promises. In the second, you switch four or five pieces of one sentence on and off. The listener's face shows only how hard it sounds; whether a piece was out of place or missing comes out after you say it. In both, a poor answer costs a mood, never a phrase, and there is no repair.
- **Take the floor** (`mode: 'floor'`): the others talk to each other and nobody asks you. After each line you keep listening or step in; the moment and the opener decide what it costs, and your point decides the rest. One scene per situation, opened from "Places".
- **Hidden interests** (`mode: 'trade'`): two colleagues have said no to something you need. Ask what is behind it, then offer the right thing with "If I ..., could you ...?". What you give without an "if" is gone, and whoever has had enough turns away for good. One scene for the meeting and one for small talk; in "Places" it takes turns with "Take the floor", and each briefing links to the other.
- **Promises**: after a practice meeting a colleague sometimes asks for something. A firm promise is a tight knot on the rope beside the table, a loose one a loose knot, a polite no none. Fetch the thing from a neighbour and bring it to the table, or be asked about it at a later briefing. The date moves once; after a month it is only a joke.
- **In the forest**: neighbours ask you to carry things (errands review phrases that are due), they gossip about what you did, and behind three bushes you can listen to colleagues and work out what they meant.
- **Pass it on**: somebody gives you a message for somebody else, and you choose the words. The sender tells you later how it arrived: a neighbour at the next chat, the table before the next meeting.
- **Walk with me**: a neighbour you have got to know asks you to walk along. Answer, add something small and ask back, and they stay close; a dead end brings silence, and too much makes them walk further away. You may leave early, politely.
- A neighbour asks for one thing at a time: a favour first, then a message, then a walk.
- **No subtitles**: on a tin-can telephone at the lower rope post, a colleague says one fast line ("Whaddaya mean, they gotta walk?"). You hear it without words, uncover only those you can't catch, say what the caller means, and see what fast speech did to each word. It is a first taste of the movie track; the "Catch fast speech" stop stays a placeholder.
- Fun comes from consequences: people react, moods shift, the meeting ends well or badly. There are levels, because the owner asked for them, but no points for speed or luck, no badges and no confetti.
- You are a rabbit in a tie and walk through a small forest. Everybody at the company is an animal. The team is building the *Nut Express*, a rope-and-basket delivery line. The humour is dry and for adults: the animals have real office problems.
- The meeting happens at a tree-stump table in the clearing. HR (Greta), the post (Pip) and Otto in his boat say hello and practise keywords with you.
- **Keywords**: 48 words, expressions and concepts (most of them C1 and C2) are written on glowing leaves in the forest; 16 leaves are out at any time. The colour of a leaf is the type of its keyword (`COLOURS` in `src/game/leaves.ts`), and the cards show it beside the type's name; on the rack the colours mean nothing. Walk into a leaf to read its card, then put the word back into its example, piece by piece: a few seconds, and only then the leaf is kept. For every leaf you keep, a new one grows a short walk away, and the card says where. Walk away earlier and it floats back. This does not count as an answer in the progress. When there are too few new words left, words you know come back on leaves, without their card: then it does count. A neighbour also says something, and you complete the answer with one of three keywords. Wrong ones are explained.
- **Levels** (`src/game/level.ts`): a step for every leaf you keep, and one for each of the first three times you use a keyword or a phrase well. Twelve steps are a level, and some levels bring a new title, from Intern on. The level is worked out from the progress and never saved, and a miss never lowers it. C2 words grow from level 3 on. The wooden rack at the bottom right (bottom left on touch screens, where the stick is on the right) shows the steps: twelve hollows that fill with leaves. How well you know each word is in "Your words".
- **Your name**: asked once on the way in, on a name tag; it can be skipped, and changed in the menu. Colleagues and neighbours call you by it.
- A loading screen covers the game until the forest is drawn: a Nut Express basket moves along its rope with the download. After 8 seconds one may go in without waiting.
- The look is a painted low-poly forest: facets, paper grain, violet shadows, olive and gold trees, teal roofs, lavender water. In the interface, colour belongs to the characters. All designs are our own.
- Next, in this order unless the owner decides otherwise: more work situations, longer branching scenes, the movie track with recorded audio, a small in-browser model that judges free answers (it would replace the inside of `src/game/judge.ts`).
- Ask before adding situations or changing the visual direction.
- Update this file and `README.md` when a decision here changes.

## Stack

- **Astro + React** for the site, **React Three Fiber** for 3D, **Zustand** for state, **Motion** for springs, **Blender MCP** for modelling.
- Ask before adding another framework, state library or 3D engine.
- Check React Three Fiber's `react` peer range before upgrading React; it can lag behind the latest release.

## Hard constraint: static only

GitHub Pages serves files and runs no server code.

- Keep Astro on static output. No SSR adapter, server endpoints, server actions or middleware that depends on a request.
- Everything shipped is public. Never put secrets in client code or `PUBLIC_` variables.
- This is an organization site served from the domain root: set `site` to `https://ingilizce.github.io` and leave `base` unset.

## Layout

```
src/content/        static JSON: roadmap.json, forest-folk.json (who says hello), keywords.json, leaf-places.json (where leaves grow), situations/<id>.json and scenes/ (rooms, repairs, story, dream, errands, gossip, overheard, ask-first, tune, floor, trade, promises, messages, calls, strolls)
src/game/           content schema, round building, judging, progress (no React)
src/stores/game.ts  the rules of a meeting
src/stores/words.ts finding keywords and practising them
src/stores/world.ts the walk between meetings: who is near, who is talking
src/stores/spoken.ts lines said outside a meeting: which one is being said, and whether anybody can be heard
src/stores/errands.ts, gossip.ts, overhear.ts  what happens in the forest; their rules are in src/game/ under the same names
src/stores/promises.ts, messages.ts, calls.ts, stroll.ts  promises, messages to pass on, the telephone and walks with a neighbour; rules in src/game/ likewise
src/scenes/beside.ts, escort.ts  how a neighbour walks beside you, and how that follows the talk
src/components/     React interface
src/scenes/         React Three Fiber scene; walk.ts (where one can walk) and shaders/ do not use React
src/scenes/forest.json  heights, obstacles and places; written by the Blender script
src/voice/          Kitten TTS in a web worker, and the browser's own voices as a fallback
src/hearing/        Moonshine in a web worker: tells which answer the learner said
src/stores/name.ts  what the others call you
src/stores/menu.ts  which page of the game menu is open
src/stores/voice.ts what is being heard right now, for the mouths
src/input/          the gamepad: reading it, moving the focus, letters on the screen (hints and signs are in components/Pad.tsx)
src/music/          the tune in the background, made with Web Audio
src/nature/         wind, water, birds and footsteps, also made with Web Audio
src/pages/          Astro routes
assets/blender/     .blend source files and the scripts that make them (not served)
assets/fit/         plays the game at many screen sizes and lists what does not fit (not served)
assets/share/       the script that sets up the picture of a shared link (not served)
assets/voice/       the scripts that prepare pronunciations, voices and hearing (not served)
public/models/      exported .glb files
```

## Content

- `src/game/schema.ts` defines the shape and `content.test.ts` checks every file. zod runs in tests only; the site imports its types.
- **A phrase id is permanent**, and unique across all situations. Saved progress refers to it.
- Rounds are drawn in random order, so every line must make sense alone, and the phrase must be the clearly best reply to each of its cues.
- Traps are real mistakes of Turkish speakers. If a competent speaker could defend one, it is not a trap. Say "sounds rude here" when that is the truth, not "wrong".
- Keywords: an id is permanent too. Each has one `uses` entry for every neighbour, and its two `rivals` must be clearly impossible in that gap, by grammar or meaning. `build` is the keyword exactly as its `example` has it, cut into words, or with `·` into parts of one word; `decoys` must fit nowhere in it. Levels are our estimate. New words grow in the order of the file, so mix kinds and levels there. Leaves have no place of their own: `leaf-places.json` has more places than there are leaves (`LEAVES` in `src/game/leaves.ts`), and a test checks that one can walk to each.
- In `scenes/`, everything spoken stands under a key named `say`; the voice build and its test find it at any depth. Ids there are permanent too, because the diary refers to them.
- Rooms (`read-the-room.json`): each contains its phrase word for word, under that phrase's `tone`. In each situation exactly one room has stakes that overrule the listener's habit. `mixRooms` only takes the place of reply rounds, so meetings keep their length.
- Repairs (`repair.json`) are joined to any phrase, so an opener must fit before all of them.
- The story (`story-launch.json`) is a graph: the first entry whose `when` fits counts, and the last one has no condition. An option is a `phrase`, your own `say` at a price, or a `text` with a `trap`. Tests walk every path. No repairs there.
- The dream (`dream.json`) lists only phrases where the `too-blunt` trap is clearly the rudest option.
- Recall forgives one typo in a word of five or more letters, never grammar. When adding phrases, extend `OTHER_WORDS` in `src/game/recall.ts` with real words that are one letter away. An answer with half or more of its words shown as hints counts as not remembered.
- Errands without their own `wrong` list use the traps of their phrase, so those reactions must fit the scene. An errand is offered only while a phrase you have met is due.
- Overheard scenes use only people who are at that place, and never the learner's name: they do not know you are there.
- You carry one thing at a time: an errand, a promised thing or a message (`isFull` in `stores/errands.ts`).
- Ask first (`ask-first.json`): each `poor` promise fails because of exactly one fact, the first because of the first `useful` question, the second because of the second. All three must sound equally possible without the facts, and no detail may appear in two of them.
- Tune (`tune.json`): every combination of pieces must be correct English. After a change, read `src/game/tune.sentences.txt` again and update it with `pnpm exec vitest run -u`. `lands` lists every sentence that lands well, because only those are spoken; a test compares it with the weights.
- Take the floor (`floor.json`): the `cue` of a line must be readable from the line itself. After every line exactly one offered opener is good English that gets you in. `src/game/floor.ts` works out what an opener does, so the content never says it. Openers and the reactions in `people` are shared by all scenes, and trap points must fit both the `half` and the `without` ending. Tests walk every path.
- Promises (`promises.json`): `trap.means` is what they hear (`firm` or `declined`). `bad` must also fit after the date has moved, and `due.loose` is milder than `due.firm`. Lines must stay true however many days later they are said. All state is in the diary as `promise-<id>`; waiting times are in `src/game/promises.ts`.
- Messages (`messages.json`): the original holds something that should stay private. `whole` and `raw` keep every fact, `soft` loses those in `loses`, `slip` keeps them but has a mistake, blame or a side taken. `later` must be funny at any time of day. A message never goes from the table to the table.
- Calls (`calls.json`): `say` is the spelling the voices read, `shown` the one on the screen where the voices need another. With every `short` word in full, the shown line must be exactly `careful`; a test checks this. The right answer comes first, and the wrong ones come from mishearing a short word. Uncovering a word never costs anything, and hidden words must not appear in labels.
- Hidden interests (`trade.json`): exactly one item per person has `yes`, with `early` for an offer before the reason is known; all others have `no`. An early refusal must not show whether the item was right. Good offers read "If ..., could you ...?". `trade.test.ts` searches every state, so run it after any change.
- Walks (`strolls.json`): every turn has a `good`, a `dull` and a `much` reply; a topic with `when: 'good'` comes only after a good one, and the last topic of a turn must start afresh. New routes must pass `beside.test.ts` (room for two, water, obstacles, feet).
- Gossip may refer to `promise-<id>`, `floor-<id>`, `trade-<id>` and `stroll-<id>`.
- To call the learner by name, write `, {name}` in a line or a reaction, in both languages. The line must also read well without it, because the name is optional, so never add a Turkish suffix to it. Never use it in phrases, traps' own texts or explanations; a test checks this. Show such text through `Say`, `T` or `Flip`, or `address()`.
- Only one order of `chunks` may be correct, decoys included.
- English explanations use simple words. Turkish is written, not translated, and uses "sen".
- Have new content reviewed by a fluent speaker of both languages before it goes live.

## Commands

`pnpm dev`, `pnpm test`, `pnpm check`, `pnpm build`. Run the last three before committing.

## Web conventions

- **Nothing scrolls.** It is a full-screen game: every screen shows all of its words and buttons at once, from a small phone to a television. Everything is laid out for 1280 x 720, and the size of `html` in `global.css` lets it grow with the screen, so write sizes in `rem` (media queries stay in px) and never count on 16 px in JavaScript.
- What does not fit gets a better layout first, then pages: `Pages.tsx` packs its children into as many pages as they need, and `Sheet.tsx` is that with the buttons always in view (briefings, explanations, results). Give it many small children, not one tall one. Last, `useFit.ts` makes the words a little smaller, never below 0.7.
- After changing a layout or adding longer texts, run the audits in `assets/fit/` in the browser: `audit.js` plays every kind of conversation at ten screen sizes in both languages, `menu.js` opens every page of the menu, and `forest.js` everything that can stand over the walk. They list what is cut off, sticks out or scrolls, and should list nothing. `audit({ pad: true })` does it with the hints of a gamepad.
- After merging or editing a store, restart `pnpm dev` before an audit: otherwise the page and the script may hold two copies of it.
- What is direct in `Pages` or in its sections and lists counts as one piece; those sections and lists have no box of their own (`display: contents`), except in a `Sheet`. `data-new-page` begins a new page.
- A page of the menu uses `Pages inMenu` or `Sections`, inside `MenuBody` if a card can take its place. A page below another registers its way back with `useMenuBack`. Styles are in `src/styles/menu.css`, for wood (`.page--wooden`) and without.
- A card over the walk has three layouts: upright, wide, and low (a phone on its side, where it stands on the right). Their words go in `.them`, yours in `.you`, long texts in `Pages`, and its "go on" button calls `readOn()` first, which turns the page. The limits of the low layout are in the CSS and in `CameraRig.tsx` (`LOW`, `BESIDE`): change both.
- Two fonts: titles are in Sigmar (`--title`), everything else in Bricolage Grotesque (`--words`). The list of titles is one rule near the top of `global.css`. Sigmar is wide and has one weight, so keep titles short and at `font-weight: 400`. Another title font must have ğ, ş, ı and İ; many fat ones do not.
- **The whole game can be played with a gamepad.** `src/input/drive.ts` only does what a person could do with the page: it moves the focus, presses buttons and pushes the stick of the walk. So whatever one can do must be a real button that can have the focus, and then it works by itself.
- Marks for the gamepad: `data-back` on the way back or out (B), `data-turn="back"` and `"on"` on what turns pages (LB, RB), `data-pad-first` on what gets the focus first in a new step. Write the sign of a key as `<Key name="E" />`; it changes to the button of the gamepad in use, and that button presses it. `<Key pad="x" />` shows only with a gamepad.
- `is-pad` on the root means that a gamepad is in use; a mouse, a finger or a key ends it. Try it without one through `assets/fit/fake-pad.js`. Browsers may not take its buttons for a gesture, so sound and full screen can need one touch or key first; a hint says so.
- Scene and interface never talk directly: both read and call the stores in `src/stores/`. Rules belong there or in `src/game/`, with tests.
- One canvas stays mounted on every screen, so the camera can travel. Do not mount a second one.
- One menu serves every screen (`Menu.tsx`, opened by its button or Escape). It stops voices and closes the microphone, and the game's own keys rest while it is open: check `isMenuOpen()` in new key handlers. New settings and pages go there.
- With the 3D scene, the top bar, "Places", "Your goal" and the menu are made of wood. The HTML stays the layout, the focus and the clicks: `Woodwork.tsx` reads where each `[data-wood="light|pale|dark|teal|slice"]` element is, and `carve.ts` builds a plank or a slice of a log there with its words, icons, switch and pegs. So a new item needs only HTML and a `data-wood`.
- In the bar, a piece hangs on ropes; with `data-stands` it stands on posts at the lower edge instead, like the rack. `.leaves > span` becomes a leaf in the colour the CSS gives it.
- `Woodwork.tsx` marks what it draws with `data-carved`, and only then does the page hide its own ink. Set text colours in CSS; the painter reads them. Without WebGL, and in the bar of a meeting on a phone held sideways, the same HTML shows plainly: check both.
- Phones play on the whole screen (`useFullscreen.ts`): Android from the first tap that starts the game, unless somebody turned it off in the menu. Safari on an iPhone gives it only to a game opened from the Home Screen, so the menu explains how to put it there.
- The picture goes under the notch, the clock and the home bar; words and buttons do not. In CSS use `--safe-*`, `--screen` and `--room`, not `env()` or `100svh`: from the Home Screen, iOS leaves the height of the clock out of `svh`. The iOS simulator shows everything near the camera in shadow, which real devices do not.
- The keyboard of a phone comes over the picture and never makes it smaller (`interactive-widget` in the viewport tag, and `useFixedHeight.ts` for browsers that shrink the window anyway). So a text field must sit in the upper half of the screen on touch devices.
- Safari from iOS 26 on shows a page behind its clock and address bar, but only parts that are scrolled there, and it stops doing so when something `position: fixed` covers the window. So there (`:root.behind-bars`, upright) the picture is taller than the window and the page rests at `--peek-top`: use `restingScroll()`, not 0, and nothing fixed. Check changes in the iOS simulator; Chrome cannot show this.
- Everything must also be reachable through the "Places" list, for keyboards, screen readers and devices without WebGL.
- The game must stay fully playable without the 3D scene and without sound.
- Neighbours can be away from home: use `placeOf` and `areHome` in `Neighbour.tsx`, never `forest.folk`.
- Where a face or a distance answers the learner, it must stay above the words: `shiftNow` in `CameraRig.tsx` moves the picture up on the walk, or to the side on a low screen.
- A dragged tile stays exactly under the pointer, and the others make room. Tap and keyboard do everything drag does.
- The learner's name never leaves the device: it is kept apart from the progress file, and `device.ts` leaves it out for browser voices that run on a server.
- Progress is saved in `localStorage` with a `version`. Changing its shape needs a migration (version 2 added `keywords`, version 3 `diary`; older ones are still read). `diary` holds what happened, by event id: how often, how it ended last, and when. A dream writes only there, and a story only there and to its phrases. Call `hydrate()` after mount; the prerendered page has no progress.
- Search engines and shared links are for Turkish speakers: write the title, description and all other metadata in Turkish. So `<html>` is `lang="tr"`, and `<body>` is `lang="en"` because the game starts in English. `public/share.jpg` is the picture of a shared link. `assets/share/picture.js` sets it up in the running game; after a change, raise its `v` in `index.astro`.
- `robots.txt`, `sitemap.xml` and `llms.txt` in `public/` are written by hand. A new page goes into the sitemap; a new situation, or a change to what the game offers, into `llms.txt`, which is in Turkish too.
- Default to `.astro` components; use React only where there is interactivity.
- WebGL cannot render at build time: load the scene lazily and mount it only in the browser, as `Backdrop.tsx` does.
- React context does not cross Astro islands. Share state between islands through a Zustand store.
- Read stores with narrow selectors (`useStore((s) => s.field)`).
- Never set React state every frame. In `useFrame`, mutate refs and read stores with `getState()`.
- Keep essential content in HTML, not only in the canvas. Provide loading and no-WebGL fallbacks, and respect `prefers-reduced-motion`.

## Voices

People speak with [Kitten TTS 2 Nano](https://huggingface.co/KittenML/kitten-tts-2-nano) (English, int4 weights, Apache 2.0), which runs in the visitor's browser on WebAssembly through ONNX Runtime Web.

- **After changing any spoken English line or a `voice`, run `uv run assets/voice/build_voice.py`** and commit `src/voice/`. A test fails if you forget. The script works out every pronunciation, because Kitten's text front end needs Python; the browser only makes the sound. Text that is not known in advance cannot be spoken by Kitten yet, except the learner's name: `src/voice/pronounce.ts` reads it by Turkish spelling and puts it into the prepared line. A name in another alphabet is shown but not spoken.
- Each cast member and neighbour has a `voice` in the content; yours is in the script.
- The download is about 13 MB compressed (24 MB as files), so it starts only when a visitor enters with sound on, and not in data-saver mode. Until it is ready, and wherever it fails, the browser's own voices speak.
- GitHub Pages cannot send the headers WebAssembly threads need, so there is one thread. `src/voice/upcoming.ts` lists what may be said next, and those lines are made while the visitor thinks.
- Mouths follow the real sound (`live.sound`). With the browser's own voices or no sound, `planBeats` estimates from the text.
- Voices speak a little slowly, for learners. A line with `isFast` does not (only the telephone uses it); `FAST` in `kitten.ts` and `device.ts` has the speeds.

## Hearing

In a **reply** or **room** round the learner may say an answer instead of tapping it. [Moonshine Tiny](https://huggingface.co/onnx-community/moonshine-tiny-ONNX) (English, int8 weights, MIT) runs in the browser, also through ONNX Runtime Web.

- **After changing a phrase, a trap, a room or an answer of the story, run `uv run assets/voice/build_hearing.py`** and commit `src/hearing/`. A test fails if you forget.
- It does not write down free speech. It scores how well each answer on the screen fits the sound, because plain transcription fails on strong Turkish accents. So it cannot judge answers that are not on the screen, nor pronunciation.
- `src/hearing/pick.ts` holds the two limits. When unsure it asks again: a wrong guess would cost the learner a mood.
- The download is about 20 MB compressed and starts at the first press of the microphone. The sound never leaves the device, and the microphone closes after each answer.
- Tapping always works, also without a microphone, permission or the model. Do not use the browser's `SpeechRecognition`: it may send voices to a server.

## Music

`src/music/` makes a quiet tune with Web Audio while one plays; there are no audio files. `tune.ts` is the composition, `conductor.ts` the timing, `synth.ts` the instruments. `useBackground.ts` decides how loud it is: off on the title page, in a hidden tab and while the microphone is open, lower while somebody speaks (`isListening` and `isSpeaking` in `src/stores/voice.ts`). Voices and music share one `AudioContext`; an iPhone's audio session is set only through `src/voice/session.ts`.

`src/nature/` makes the sounds of the forest the same way, under the same rules and with its own switch in the menu. They must stay barely audible: quieter than the music, which is quieter than the voices (`sounds.ts` has the levels, balanced by measuring). `Player.tsx` tells `nature.ts` directly when a foot lands and how near the water is, because that happens within a frame.

## 3D asset workflow

The current models and `src/scenes/forest.json` are generated by `assets/blender/build_forest.py` with headless Blender (`kit.py` holds the tools; `animals.py`, `plants.py` and `island.py` the shapes). Change the scripts and rebuild, or a rebuild will overwrite your edits. Each animal is one skin on a skeleton; bone names such as `earL` or `foreArmR` are read by `src/scenes/body.ts`, and no bone has a rotation at rest. There are no baked animations: `src/scenes/gait.ts` works out every step from the walking speed, and a test keeps the feet from sliding. After changing the look, take new pictures for `src/components/still*.webp`. For models made by hand:

1. Model in Blender through Blender MCP. Inspect the open scene before changing it, and save before destructive operations.
2. Work in metres, apply rotation and scale, and give objects, materials and animations meaningful names; code refers to them.
3. Save the source to `assets/blender/<name>.blend`.
4. Export to `public/models/<name>.glb` with +Y up. Use kebab-case, matching the source name.
5. Check the model in the browser, not only in Blender. Procedural materials need baking to survive glTF export.

Never edit a `.glb` by hand; change the `.blend` and export again. Keep models small, since they are downloaded by visitors. Record the source and licence of any third-party asset.

If Blender MCP is not connected, say so and use headless Blender scripts.

## Deployment

- **A push to `master` changes the live site.** `.github/workflows/deploy.yml` builds, tests and type-checks, then deploys `dist/` to GitHub Pages. A failure keeps the previous version live.
- Work on a branch and merge when it is ready to publish. Don't commit `dist/`.
