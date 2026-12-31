# ingilizce.github.io

Source of [ingilizce.github.io](https://ingilizce.github.io/), an interactive 3D website.

**Pragmatik İngilizce**: pragmatic English for Turkish-speaking adults who learned the basics at school and want to use it at work.

You are a rabbit in a tie, and your colleagues are animals too. Walk through the forest, find them around a tree-stump table, and disagree without losing them. Work out what people really mean, build your sentence, choose your reply, and see how they take it. You can also practise greeting people and making small talk with them. On the way, collect advanced words, expressions and concepts from glowing leaves, put each one back into its sentence to keep it, and use them with the neighbours. For every leaf you keep a new one grows, and what you learn takes you up from intern, level by level. Learn who likes it short and who needs a kind word first, save a moment that went wrong, and find out what "soon" means before you promise it. Make promises that somebody remembers the next day, carry things and messages for the neighbours, listen from behind a bush, and catch fast speech on a tin-can telephone. Walk beside a neighbour and keep the small talk alive, get a word in when nobody asks you, find out what is behind a no, play a whole meeting whose ending stays in the forest, and be as rude as you like in a dream. The content is static JSON, progress stays in your browser, and phrases you miss come back.

It plays on one screen without scrolling, from a small phone to a television, with a mouse, a finger, a keyboard or a gamepad.

| Gamepad | |
| --- | --- |
| Left stick or cross | walk, choose |
| Right stick, triggers | look around, zoom |
| A / B | press / back |
| LB, RB | turn pages, move a piece of a sentence |
| View / Menu | places or your goal / the menu |

## Stack

| Area | Tool |
| --- | --- |
| 3D modelling | [Blender](https://www.blender.org/), driven through Blender MCP |
| Site | [Astro](https://astro.build/) (static output) with [React](https://react.dev/) |
| 3D on the web | [React Three Fiber](https://r3f.docs.pmnd.rs/) |
| Voices | [Kitten TTS 2 Nano](https://github.com/KittenML/KittenTTS) in the browser, on WebAssembly with [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) |
| Hearing | [Moonshine Tiny](https://github.com/moonshine-ai/moonshine) in the browser, the same way |
| Motion | [Motion](https://motion.dev/) |
| State | [Zustand](https://zustand.docs.pmnd.rs/) |
| Hosting | [GitHub Pages](https://docs.github.com/pages) |

Models are made in Blender, exported as `.glb`, and rendered in the browser by React Three Fiber.

## Development

Needs Node 22.23.4 or later and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm dev       # local server
pnpm test      # game rules and content
pnpm check     # types
pnpm build     # static site in dist/
```

Rebuild the 3D models with Blender 5.2. Name models after `--` to build only those:

```sh
blender -b --factory-startup --python-exit-code 1 --python assets/blender/build_forest.py -- rabbit forest
```

Prepare the voices after changing what people say, with [uv](https://docs.astral.sh/uv/):

```sh
uv run assets/voice/build_voice.py     # what people say
uv run assets/voice/build_hearing.py   # what you can answer
```

The voice model in `src/voice/` is by KittenML, under the [Apache License 2.0](src/voice/LICENSE.txt). The hearing model in `src/hearing/` is by Moonshine AI, under the [MIT License](src/hearing/LICENSE.txt).

Conventions for contributors and coding agents are in [AGENTS.md](AGENTS.md).
