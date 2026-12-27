# ingilizce.github.io

Source of [ingilizce.github.io](https://ingilizce.github.io/), an interactive 3D website.

**Herkes için İngilizce** (English for everyone).

> **Status:** early setup. The stack is decided, but the app is not scaffolded yet and the content is still to be defined. The live site is a placeholder `index.html`.

## Stack

| Area | Tool |
| --- | --- |
| 3D modelling | [Blender](https://www.blender.org/), driven through Blender MCP |
| Site | [Astro](https://astro.build/) (static output) with [React](https://react.dev/) |
| 3D on the web | [React Three Fiber](https://r3f.docs.pmnd.rs/) |
| State | [Zustand](https://zustand.docs.pmnd.rs/) |
| Hosting | [GitHub Pages](https://docs.github.com/pages) |

Models are made in Blender, exported as `.glb`, and rendered in the browser by React Three Fiber.

## Development

Setup commands will be added here once the Astro project is scaffolded.

Conventions for contributors and coding agents are in [AGENTS.md](AGENTS.md).
