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

The entire app is three source files:

- `src/main.tsx` — React entry point; mounts `<App>` into `#root` (see `index.html`)
- `src/App.tsx` — page shell (hero, title, and the `<Tracker>` component)
- `src/components/Tracker.tsx` — the only stateful component. All timekeeping lives here.

`Tracker` state model: a Start/Stop toggle. On Start it records `Date.now()`; on Stop it adds the elapsed interval (converted to hours) to an accumulated `time` total. State (`isWorking`, `time`, `startTime`) is persisted to `localStorage` under the key `workjournal.tracker` — a lazy initializer reads it on mount and a `useEffect` writes it on every change, so a reload mid-session keeps counting from the original start time. While running, the displayed total ticks live once per second (a `now` value driven by a `setInterval`); the displayed value is derived as `time + (now - startTime)`, while the persisted `time` accumulator itself only advances on Stop.

## Notes

- `README.md` is the unmodified Vite starter template and does not describe this app.
- TypeScript config is split: `tsconfig.app.json` (browser/`src`) and `tsconfig.node.json` (Vite config), referenced from the root `tsconfig.json`.
- ESLint uses the flat-config format (`eslint.config.js`) with the TypeScript, react-hooks, and react-refresh plugins; `dist` is ignored.
