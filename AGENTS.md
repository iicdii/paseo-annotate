# AGENTS.md

## Overview

`paseo-annotate` is a public Paseo plugin (minimum Paseo `>=0.22.0`) that lets users select passages in assistant replies, attach them as composer chips with an optional comment, keep persistent numbered highlights with badges on the reply, and search earlier reply paragraphs from the composer attachment menu.

- Selection, comments, highlights, badges, hover previews, jumps and shortcuts require the Electron desktop app or the web.
- On iOS, Android and the experimental GPUI desktop app, all DOM features are disabled and the attachment picker and React Native quote list remain available.
- Keep runtime `dependencies` empty in `package.json` so users install cleanly without an npm shrinkwrap lockfile.

## Commands

Use `pnpm` for all local development (declared in `packageManager` in `package.json`):

```bash
pnpm install
pnpm typecheck
pnpm test
```

Local installation into a running Paseo daemon:

```bash
paseo plugin install "$PWD"   # first time
paseo plugin reload annotate
```

## Directory Layout

- `index.client.tsx`: client runtime entry. Registers the attachment source, ComposerPill and two agent shortcuts. Installs DOM layers only on Electron desktop and web.
- `index.server.ts`: daemon subprocess entry. Registers `annotate.search` and `annotate.report-focus` RPC handlers.
- `shared/`: runtime-neutral contracts and pure helpers bundled into both client and server (`contracts.ts`, `format.ts`, `paragraphs.ts`).
- `client/`: client-only state, i18n, attachment source definition, anchor matching, and runtime coordination (`runtime.ts`, `store.ts`, `anchor.ts`, `source.ts`, `i18n.ts`, `i18n-resources.ts`).
- `client/composer-pill.tsx`: cross-platform quote list. Use SDK controls, keep browser operations behind the runtime bridge and pure display logic in `client/popover-plan.ts`. Leave attachment layout to Paseo.
- `client/dom/`: browser DOM modules (`host.ts`, `text.ts`, `selection.ts`, `highlights.ts`).
- `server/`: daemon-only RPC implementations (`search.ts`).
- `test/`: `node --test` unit tests (`*.test.ts`).
- `docs/`: architecture guide, ADRs, and CIRs (see `docs/README.md`).

## Runtime Boundaries and Hard Constraints

- **`shared/` isolation**: modules under `shared/` may import only `@getpaseo/plugin` root exports, `zod`, and other `shared/` modules. Never import React, React Native, Node APIs, `@getpaseo/plugin/client`, or `@getpaseo/plugin/server` (including type-only and transitive imports).
- **No DOM lib in `tsconfig.json`**: do not add `"DOM"` to `compilerOptions.lib` and do not add `/// <reference lib="dom" />`. Client code also runs on React Native (iOS/Android). Guard every browser-only path with `isWeb()` from `client/dom/host.ts`.
- **Single selector contract**: keep all Paseo host DOM selectors exclusively in `client/dom/host.ts`. Do not scatter host selectors across other modules.
- **Do not mutate Paseo's chat DOM**: paint highlights via the CSS Custom Highlight API and render badges in a separate shadow-root overlay.
- **Safe DOM rendering**: never interpolate user text, quoted passages, or translations into `innerHTML`. Use `textContent` and `setAttribute`.
- **Clean teardown**: release all timers, event listeners, `MutationObserver` instances, `CSS.highlights` entries, injected `<style>`/overlay elements, and the `globalThis` coordinator when the last instance unloads.

## Translations

- UI copy lives in `client/i18n-resources.ts` across all 9 Paseo app languages: `en`, `ko`, `ja`, `zh-CN`, `es`, `fr`, `pt-BR`, `ru`, `ar`.
- Whenever you add, rename, or change a UI text key, update all 9 languages together and ensure `pnpm test` passes (including `defineTranslations` validation).
- Prompt text sent to agents in `shared/format.ts` is intentionally fixed English regardless of app locale.

## Documentation

- Record new architectural or design decisions as ADRs under `docs/adr/`, and record behavior-changing work as CIRs under `docs/cir/`. See `docs/README.md` for naming, templates, and guidelines.
- Always update `README.md`, `README.ko.md`, `README.ja.md` and `README.zh-CN.md` together. Keep all four `OVERVIEW*.md` listings in sync with them and link each README to its own language.
- `OVERVIEW.md` is the Paseo plugin registry listing page. Never include `paseo plugin add`, `npm install`, or `npm i` anywhere in `OVERVIEW.md` or `OVERVIEW.*.md`.

## Release

- Never run `npm publish` locally. To release, bump `version` in `package.json`, push a `vX.Y.Z` tag, and publish a GitHub Release — `.github/workflows/release.yml` runs tests and publishes to npm via OIDC.

## Public Repository Rules

This is a public open-source repository. Never commit internal company information, private URLs, internal tool references, or personal data.
