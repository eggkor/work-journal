# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

Work Journal is a single-page React app for tracking work hours. It is a Vite + React 19 + TypeScript project managed with **Bun** (`bun.lock`; use `bun` / `bunx`, not npm).

## Commands

- `bun run dev` — start the Vite dev server with HMR
- `bun run build` — type-check (`tsc -b`) then produce a production build in `dist/`
- `bun run lint` — run ESLint over the repo
- `bun run preview` — serve the built `dist/` locally

There is no test framework configured.

## Architecture

The app is four source files plus one library module:

- `src/main.tsx` — React entry point; mounts `<App>` into `#root` (see `index.html`)
- `src/App.tsx` — page shell (hero, title, and the `<Tracker>` component)
- `src/components/Tracker.tsx` — the only component owning timekeeping state
- `src/components/WeekCalendar.tsx` — presentational week grid; takes state as props
- `src/lib/intervals.ts` — pure helpers: types, storage, date math, day-splitting

`Tracker` state model: a Start/Stop toggle. On Start it records `Date.now()` in `startTime`; on Stop it pushes a completed `{ start, end }` **interval** onto an `intervals` array. The total is *derived* from that array (`totalHours`), never stored — the interval list is the single source of truth, which is what makes the calendar possible. State (`isWorking`, `startTime`, `intervals`) is persisted to `localStorage` under the key `workjournal.tracker` — a lazy initializer reads it on mount and a `useEffect` writes it on every change, so a reload mid-session keeps counting from the original start time. While running, the display ticks via a `now` value driven by a `setInterval` every 36s (the total shows 2 decimal hours, so it can only change every 0.01h = 36s); the in-progress session is added to the total and drawn as a live block as `{ start: startTime, end: now }`.

Storage is versioned (`version: 2`). `loadState` discards any save lacking that version: the pre-calendar format stored only an accumulated total with no timestamps, so there is nothing to place on a calendar.

`WeekCalendar` renders 7 day columns × 24 hour rows. Each interval is absolutely positioned within its day column using `top`/`height` as **percentages** of the column, computed by `dayFraction` against the day's real length — so DST days (23h/25h) stay correct. Intervals crossing midnight are cut into per-day segments by `splitByDay` before rendering; a session is otherwise unrenderable in a single day column.

## Notes

- `README.md` is the unmodified Vite starter template and does not describe this app.
- TypeScript config is split: `tsconfig.app.json` (browser/`src`) and `tsconfig.node.json` (Vite config), referenced from the root `tsconfig.json`.
- ESLint uses the flat-config format (`eslint.config.js`) with the TypeScript, react-hooks, and react-refresh plugins; `dist` is ignored.
