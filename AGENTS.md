# AGENTS.md

Interactive 3D website for the `ingilizce` GitHub organization, served at https://ingilizce.github.io/.

**Goal: "Herkes için İngilizce"** (English for everyone). The site is for a general audience. The earlier "Yazılımcılar için İngilizce" (English for software developers) focus is retired; don't assume visitors are technical.

## Current state

- The Astro app is not scaffolded yet. The root `index.html` is the live placeholder.
- Beyond the goal above, content and design are undecided. Ask; don't invent site copy, features or a visual direction.
- Update this file and `README.md` when a decision here changes or a "planned" item becomes real.

## Stack

- **Astro + React** for the site, **React Three Fiber** for 3D, **Zustand** for state, **Blender MCP** for modelling.
- Ask before adding another framework, state library or 3D engine.
- Check React Three Fiber's `react` peer range before upgrading React; it can lag behind the latest release.

## Hard constraint: static only

GitHub Pages serves files and runs no server code.

- Keep Astro on static output. No SSR adapter, server endpoints, server actions or middleware that depends on a request.
- Everything shipped is public. Never put secrets in client code or `PUBLIC_` variables.
- This is an organization site served from the domain root: set `site` to `https://ingilizce.github.io` and leave `base` unset.

## Planned layout

```
assets/blender/     .blend source files (not served)
public/models/      exported .glb files
src/pages/          Astro routes
src/components/     Astro and React UI
src/scenes/         React Three Fiber scenes and models
src/stores/         Zustand stores
```

## Web conventions

- Default to `.astro` components; use React only where there is interactivity.
- Mount the R3F `<Canvas>` with `client:only="react"`. WebGL cannot render at build time.
- React context does not cross Astro islands. Share state between islands through a Zustand store.
- Read stores with narrow selectors (`useStore((s) => s.field)`).
- Never set React state every frame. In `useFrame`, mutate refs and read stores with `getState()`.
- Keep essential content in HTML, not only in the canvas. Provide loading and no-WebGL fallbacks, and respect `prefers-reduced-motion`.

## 3D asset workflow

1. Model in Blender through Blender MCP. Inspect the open scene before changing it, and save before destructive operations.
2. Work in metres, apply rotation and scale, and give objects, materials and animations meaningful names; code refers to them.
3. Save the source to `assets/blender/<name>.blend`.
4. Export to `public/models/<name>.glb` with +Y up. Use kebab-case, matching the source name.
5. Check the model in the browser, not only in Blender. Procedural materials need baking to survive glTF export.

Never edit a `.glb` by hand; change the `.blend` and export again. Keep models small, since they are downloaded by visitors. Record the source and licence of any third-party asset.

If Blender MCP is not connected, say so instead of substituting made-up geometry.

## Deployment

- Today: Pages publishes the root of `master` directly, so **a push to `master` changes the live site**.
- Planned: a GitHub Actions workflow builds Astro and deploys `dist/`. The Pages source must be switched to "GitHub Actions" at the same time.
- Keep the root `index.html` until that switch. Don't commit `dist/`.
