# ingilizce.github.io

Source of [ingilizce.github.io](https://ingilizce.github.io/), an interactive 3D website.

**Herkes için İngilizce** (English for everyone).

The first lesson is a small 3D room that obeys English. It teaches six words (cat, ball, cup, box, table, chair) and four concepts (in, on, under, next to): touch things to hear their names, move them and read what happened, follow instructions, then build sentences the room carries out.

## Stack

| Area | Tool |
| --- | --- |
| 3D modelling | [Blender](https://www.blender.org/), driven through Blender MCP |
| Site | [Astro](https://astro.build/) (static output) with [React](https://react.dev/) |
| 3D on the web | [React Three Fiber](https://r3f.docs.pmnd.rs/) |
| Motion | [Motion](https://motion.dev/) |
| State | [Zustand](https://zustand.docs.pmnd.rs/) |
| Hosting | [GitHub Pages](https://docs.github.com/pages) |

Models are made in Blender, exported as `.glb`, and rendered in the browser by React Three Fiber.

## Development

Needs Node 22.23.4 or later and [pnpm](https://pnpm.io/).

```sh
pnpm install
pnpm dev       # local server
pnpm test      # lesson logic
pnpm check     # types
pnpm build     # static site in dist/
```

Rebuild the 3D models with Blender 5.2:

```sh
blender -b --factory-startup --python-exit-code 1 --python assets/blender/build_models.py
```

Conventions for contributors and coding agents are in [AGENTS.md](AGENTS.md).
