# Work Journal

[![CI](https://github.com/eggkor/work-journal/actions/workflows/ci.yml/badge.svg)](https://github.com/eggkor/work-journal/actions/workflows/ci.yml)

**Live:** [eggkor.github.io/work-journal](https://eggkor.github.io/work-journal/)

A single-page app for tracking work hours. Press **Start** when you begin, **Stop** when you finish, and every session lands on a week calendar so you can see where the time actually went.

Runs entirely in the browser — no account, no server, no network calls.

## What it does

- **Start/Stop timer** with a running total in decimal hours. Reload mid-session and it keeps counting from the original start time.
- **Week calendar** — 7 day columns × 24 hours, with every recorded session drawn as a block at the time it happened. Hover a block for its exact span; the in-progress session shows as a live block that grows as you work.
- **Tags** — label what you were working on, either as you go (the input beside Start) or after the fact (click any block). Tagged sessions are coloured by tag, and each week gets a per-tag hours breakdown.
- **Editing** — clicking a saved block also lets you adjust its start and end times.
- **Export / import** — download your journal as a JSON file, and import one back. Importing shows you what will change and lets you *merge* (keep both sides, newest copy of anything that differs) or *replace*.

Sessions that run past midnight are split across the two days, so a 23:00–01:30 session appears in both columns rather than vanishing or overflowing.

## Your data

Everything is stored in `localStorage` under the key `workjournal.tracker`. That means:

- Your journal lives in **one browser profile on one machine**. It does not sync, and it is not backed up anywhere.
- **Clearing site data deletes your journal.** Use **Export** to keep a copy — that file is currently your only backup.

Export writes a JSON file (`workjournal-2026-07-15.json`) containing every completed session. Import reads one back and always asks before changing anything:

```
Import workjournal-2026-07-15.json?
  12 new    3 already present    1 newer in the file

  [ Merge ]  [ Replace ]  [ Cancel ]
```

**Merge** is non-destructive: it keeps everything on both sides and, where the same session differs, takes whichever copy was edited more recently. Importing the same file twice does nothing the second time. **Replace** discards what is in this browser and keeps only the file's contents.

A running session is not included in an export until you Stop it. Sessions are matched by a stable id, so a journal can be merged across devices without duplicating.

## Security

Dependencies are scanned two ways:

- **`bun audit`** runs in CI, checking `bun.lock` against the advisory database and failing on high/critical vulnerabilities.
- **[Dependabot](.github/dependabot.yml)** opens weekly PRs to bump vulnerable or stale packages, and to keep the GitHub Actions current.

## Getting started

Requires [Bun](https://bun.sh) (this project uses `bun`/`bunx`, not npm — it has a `bun.lock`).

```sh
bun install   # also activates the git commit hook, see below
bun run dev   # http://localhost:5173
```

## Scripts

| Script | What it does |
| --- | --- |
| `bun run dev` | Vite dev server with HMR |
| `bun run build` | Type-check (`tsc -b`), then build to `dist/` |
| `bun run preview` | Serve the built `dist/` locally |
| `bun run lint` | ESLint over the repo |
| `bun run test` | Run the Vitest unit suite once (`test:watch` to re-run on change) |
| `bun run e2e` | Run the Playwright end-to-end suite (`e2e:ui` for the runner UI) |
| `bun run release` | Bump version, regenerate `CHANGELOG.md`, tag |

The first `bun run e2e` on a fresh clone needs the browser binary: `bunx playwright install chromium`.

## Project layout

```
src/
  main.tsx                  React entry point
  App.tsx                   page shell
  components/Tracker.tsx    owns all timekeeping state
  components/WeekCalendar.tsx   the week grid (presentational)
  components/JournalIO.tsx  export/import UI
  lib/intervals.ts          types, storage, date maths, day-splitting
  lib/journal.ts            export format, validation, merge
```

The data model is the interesting part: a session is stored as a `{ id, start, end, tag?, updatedAt }` interval and the total is *derived* from the list, rather than the total being accumulated and the timestamps thrown away. That is what makes the calendar possible. `id` and `updatedAt` are what let two journals merge without duplicating.

Calendar blocks are positioned as percentages of each day's *real* length, so 23- and 25-hour daylight-saving days stay correct.

## Commits and releases

Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, …). This is enforced by a commitlint `commit-msg` hook, installed automatically by `bun install`:

```
$ git commit -m "fixed stuff"
✖   subject may not be empty [subject-empty]
✖   type may not be empty [type-empty]
```

`CHANGELOG.md` is generated from those messages by `bun run release` — edit the commits, not the file. Because the project is pre-1.0, a `feat:` only bumps the patch digit; use `bun run release -- --release-as minor` when you want a `0.x` bump.

See [CLAUDE.md](CLAUDE.md) for the fuller architecture notes.

## Deployment

Every push to `main` that passes lint, build, unit tests, and e2e is published automatically to [GitHub Pages](https://eggkor.github.io/work-journal/) by the `deploy` job in [`ci.yml`](.github/workflows/ci.yml) — nothing to run by hand. See CLAUDE.md for how the base path is handled.

## Known gaps

- **Two test layers: Vitest** (`bun run test`) for the pure `src/lib/` logic and **Playwright** (`bun run e2e`) for the end-to-end UI flows. There are no React component-unit tests in between — that middle layer is intentionally skipped, with e2e covering the integration surface instead.
- **Sessions cannot be deleted** — but a saved session can be retagged and its start/end times edited (click any block).
- Past 12 distinct tags, tag colours repeat (the labels still disambiguate).
