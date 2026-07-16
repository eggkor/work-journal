# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Work Journal is a single-page React app for tracking work hours. It is a Vite + React 19 + TypeScript project managed with **Bun** (`bun.lock`; use `bun` / `bunx`, not npm).

## Commands

- `bun run dev` — start the Vite dev server with HMR
- `bun run build` — type-check (`tsc -b`) then produce a production build in `dist/`
- `bun run lint` — run ESLint over the repo
- `bun run preview` — serve the built `dist/` locally
- `bun run release` — bump the version, regenerate `CHANGELOG.md`, and tag (see below)
- `bun run test` — run the Vitest unit suite once; `bun run test:watch` re-runs on change
- `bun run e2e` — run the Playwright end-to-end suite; `bun run e2e:ui` opens the runner UI

**Unit tests (Vitest)** — chosen over Jest because it reuses the existing Vite config and transform (no `ts-jest`/babel/ESM glue) while keeping a Jest-compatible `describe/it/expect` API. Config is the `test` block in `vite.config.ts` (`environment: 'node'`, `include: ['src/**/*.test.{ts,tsx}']` so it never grabs the e2e `.spec.ts` files); tests import from `vitest` explicitly rather than relying on globals, so no `tsconfig` change is needed. Coverage is deliberately limited to the pure `src/lib/` modules (`intervals.test.ts`, `journal.test.ts`) — the day math, tag-hue assignment, and parse/merge/import contracts — where the logic is subtle and DOM-free; `localStorage` in `loadState` tests is a `vi.stubGlobal` shim.

**End-to-end tests (Playwright)** — in `e2e/`, configured by `playwright.config.ts`. They own the integration flows Vitest deliberately skips: Start/Stop wiring, reload persistence, tagging, calendar navigation, click-to-retag, start/end time editing, and the export/import round-trip. The `webServer` builds and serves the real app (`bun run build && vite preview` on port 4173), so specs run against production output. `page.clock.install({ time })` fixes the clock (and lets the timer test fast-forward) for deterministic hour totals; `e2e/helpers.ts` seeds a `TrackerState` into `localStorage` via `addInitScript` and builds import files in-memory (timezone-robust) rather than from static fixtures. Export is captured with `waitForEvent('download')` after stubbing `URL.revokeObjectURL` to a no-op so the immediate revoke in `handleExport` can't truncate the capture. ESLint gets a Node-globals override for `e2e/**` + `playwright.config.ts`; `tsc -b` ignores e2e since it isn't in the app/node tsconfigs.

## Commits and releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/): `type(scope): subject`, where `type` is one of `feat`, `fix`, `perf`, `refactor`, `revert`, `docs`, `style`, `test`, `build`, `ci`, `chore`. This is not merely style — `CHANGELOG.md` is generated *from* these messages, so a commit typed `chore` when it adds a feature is invisible to users reading the changelog.

A commitlint `commit-msg` hook (`.husky/commit-msg`, config in `commitlint.config.js`) rejects non-conventional messages at commit time. Husky is wired up by the `prepare` script, so `bun install` activates the hook in a fresh clone — no manual step. `git commit --no-verify` bypasses it if you genuinely need to.

`bun run release` runs [commit-and-tag-version](https://github.com/absolute-version/commit-and-tag-version), which infers the next semver from the commits since the last tag (`fix:` → patch, `feat:` → minor, `BREAKING CHANGE:` in the body → major), rewrites `CHANGELOG.md`, commits that as `chore(release): x.y.z`, and creates tag `vx.y.z`. Useful flags:

- `bun run release -- --dry-run` — print what it would do, change nothing
- `bun run release -- --release-as minor` — override the inferred bump
- `bun run release -- --first-release` — tag the current version without bumping

`.versionrc.json` decides which types appear in the changelog; `docs`/`style`/`test`/`build`/`ci`/`chore` are deliberately hidden as noise. `CHANGELOG.md` is generated — edit the commits, not the file.

## Deployment

The app is a static build, so it ships to [GitHub Pages](https://eggkor.github.io/work-journal/) with no server. `.github/workflows/ci.yml` adds a `deploy` job that runs only `on: push` to `main` (never on PRs) and only after `needs: [check, e2e]` succeed, so nothing broken ever publishes. It builds with `bun run build`, then hands `dist/` to the official `actions/upload-pages-artifact` + `actions/deploy-pages` pair — no gh-pages branch, no deploy token to manage, just the `pages: write` / `id-token: write` permissions Pages' OIDC deployment needs.

Because `eggkor/work-journal` is a project (not user/org) Pages site, the app is served from a subpath: `https://eggkor.github.io/work-journal/`, not the domain root. Vite's `base` therefore has to be `/work-journal/` for that one build — but *not* for local dev, `bun run build` run by hand, or the `vite preview` that Playwright's e2e suite builds and serves (see Commands above) — those all still expect `/`. Rather than branch on Vite's `command` (which can't tell "the deploy's production build" apart from "e2e's production build" — both are `vite build`), `vite.config.ts` reads a `GITHUB_PAGES` env var that only the deploy job sets. Bump it if the repo is ever renamed.

## Architecture

The app is four source files plus one library module:

- `src/main.tsx` — React entry point; mounts `<App>` into `#root` (see `index.html`)
- `src/App.tsx` — page shell (hero, title, and the `<Tracker>` component)
- `src/components/Tracker.tsx` — the only component owning timekeeping state
- `src/components/WeekCalendar.tsx` — presentational week grid; takes state as props
- `src/lib/intervals.ts` — pure helpers: types, storage, date math, day-splitting

`Tracker` state model: a Start/Stop toggle. On Start it records `Date.now()` in `startTime`; on Stop it pushes a completed `{ start, end, tag? }` **interval** onto an `intervals` array. The total is *derived* from that array (`totalHours`), never stored — the interval list is the single source of truth, which is what makes the calendar possible. State (`isWorking`, `startTime`, `intervals`, `currentTag`) is persisted to `localStorage` under the key `workjournal.tracker` — a lazy initializer reads it on mount and a `useEffect` writes it on every change, so a reload mid-session keeps counting from the original start time. While running, the display ticks via a `now` value driven by a `setInterval` every 36s (the total shows 2 decimal hours, so it can only change every 0.01h = 36s); the in-progress session is added to the total and drawn as a live block as `{ start: startTime, end: now }`.

Storage is versioned (`version: 2`). `loadState` discards any save lacking that version: the pre-calendar format stored only an accumulated total with no timestamps, so there is nothing to place on a calendar. Fields added *within* v2 (such as tags) must stay backward compatible — default them in `loadState` rather than bumping the version, or existing journals get wiped.

**Tags.** Each interval carries an optional `tag`; `currentTag` holds the running session's tag (typed into the input beside Start) until Stop commits it. Empty/whitespace tags normalize to `undefined`, never `""` — `normalizeTag` is the only place that decides this. Tags are edited after the fact by clicking a block, which opens an editor calling `onRetag(sourceId, tag)`; the same editor edits a saved session's start/end via `onReschedule(sourceId, start, end)`. The identity is `sourceId` (the source interval's `id`), since a split segment's own `start`/`end` are the clipped values, not the interval's. Time editing is offered only for saved intervals — the live session has no row yet (`sourceId === LIVE_ID`, not found in `intervals`), so its block stays tag-only. Editor time inputs are `datetime-local` at minute precision; `saveEditor` reschedules only when a value actually changed, so an untouched edit preserves the original sub-minute timestamps.

**Export/import** (`src/lib/journal.ts`, `src/components/JournalIO.tsx`). Export writes a `{ app, schema, exportedAt, intervals }` envelope. `SCHEMA_VERSION` is the *file* format's version and is deliberately separate from the localStorage `version`: a file outlives the browser that wrote it and is the contract a future backend reads, so the two version independently.

Each interval carries a `id` (uuid) and `updatedAt`. **`id` is the identity, not `start`** — merging two devices can legitimately produce different sessions that began in the same millisecond, so `start` stopped being a safe key the moment import existed. Retagging matches on `id` and bumps `updatedAt`; the running session uses the `LIVE_ID` sentinel since it has no row until Stop.

`mergeIntervals` keeps the newer `updatedAt` per id, ties going to the local copy — which is what makes importing the same file twice a no-op. Preserve that property; it is the difference between a safe import and one that duplicates a journal on every re-import. `parseJournal` treats files as untrusted and rejects the *whole* file on any malformed row rather than importing what parses, but tolerates missing `id`/`updatedAt` so a hand-written file works.

These fields exist with Supabase in mind: `id` as primary key, `updatedAt` as the conflict resolver.

`tagHues` assigns each tag a colour **by order of first use**, not by hashing its text. This is deliberate: any hash collides (12 hues, 8 tags → a shared colour is near-certain), and hashing to `% 360` merely trades collisions for near-misses that read as the same colour. Ordering by first use keeps colours both distinct and permanent, since a tag's first use never changes. Always derive it from *all* intervals — deriving from one week's segments would make tags change colour as you page between weeks.

`WeekCalendar` renders 7 day columns × 24 hour rows. Each interval is absolutely positioned within its day column using `top`/`height` as **percentages** of the column, computed by `dayFraction` against the day's real length — so DST days (23h/25h) stay correct. Intervals crossing midnight are cut into per-day segments by `splitByDay` before rendering; a session is otherwise unrenderable in a single day column.

## Notes

- `README.md` describes the app for humans (what it does, data caveats, scripts, known gaps); this file carries the architecture detail. Keep them in step when behaviour changes.
- TypeScript config is split: `tsconfig.app.json` (browser/`src`) and `tsconfig.node.json` (Vite config), referenced from the root `tsconfig.json`.
- ESLint uses the flat-config format (`eslint.config.js`) with the TypeScript, react-hooks, and react-refresh plugins; `dist` is ignored.
