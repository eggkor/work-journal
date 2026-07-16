import type { Page } from "@playwright/test";

import type { Interval } from "../src/lib/intervals";

/** localStorage key the Tracker persists to (see src/lib/intervals.ts). */
export const STORAGE_KEY = "workjournal.tracker";

/** Local-time epoch ms for an ISO string — matches the app's local day math. */
export const at = (iso: string) => new Date(iso).getTime();

/**
 * Write a v2 TrackerState to localStorage *before* the app loads, so a spec can
 * start from a known journal instead of driving the timer to create one.
 */
export async function seedJournal(page: Page, intervals: Interval[]) {
  await page.addInitScript(
    (payload: { key: string; state: unknown }) => {
      localStorage.setItem(payload.key, JSON.stringify(payload.state));
    },
    {
      key: STORAGE_KEY,
      state: { version: 2, isWorking: false, startTime: 0, intervals, currentTag: "" },
    },
  );
}

/** Read the persisted intervals back out, for asserting a change landed. */
export function readIntervals(page: Page): Promise<Interval[]> {
  return page.evaluate((key) => {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw).intervals as Interval[]) : [];
  }, STORAGE_KEY);
}

/**
 * An export-file payload for `setInputFiles`, built in-test rather than from a
 * static fixture so the interval timestamps land on the right local day
 * regardless of the machine's timezone.
 */
export function journalFile(intervals: Interval[], name = "journal.json") {
  const body = JSON.stringify({ app: "workjournal", schema: 1, exportedAt: 0, intervals });
  return { name, mimeType: "application/json", buffer: Buffer.from(body) };
}
