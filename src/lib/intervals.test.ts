import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  addDays,
  dayFraction,
  loadState,
  normalizeTag,
  splitByDay,
  startOfDay,
  tagHues,
  tagTotals,
  todayHours,
  UNTAGGED,
  type DaySegment,
  type Interval,
} from "./intervals";

/** Local-time epoch ms, so day math is exercised in the runner's own zone. */
const t = (year: number, month: number, day: number, hour = 0, min = 0) =>
  new Date(year, month, day, hour, min, 0, 0).getTime();

const iv = (over: Partial<Interval> = {}): Interval => ({
  id: "a",
  start: 0,
  end: 0,
  updatedAt: 0,
  ...over,
});

describe("todayHours", () => {
  const now = t(2026, 5, 15, 12); // Mon 15 Jun 2026, noon

  it("counts a session that lies entirely within today", () => {
    const sessions = [iv({ start: t(2026, 5, 15, 9), end: t(2026, 5, 15, 11) })];
    expect(todayHours(sessions, false, 0, now)).toBeCloseTo(2, 5);
  });

  it("counts only the part of a midnight-crossing session that falls in today", () => {
    const sessions = [iv({ start: t(2026, 5, 14, 23), end: t(2026, 5, 15, 1) })];
    expect(todayHours(sessions, false, 0, now)).toBeCloseTo(1, 5);
  });

  it("ignores a session on another day", () => {
    const sessions = [iv({ start: t(2026, 5, 14, 9), end: t(2026, 5, 14, 11) })];
    expect(todayHours(sessions, false, 0, now)).toBe(0);
  });

  it("clips the running session to today too", () => {
    expect(todayHours([], true, t(2026, 5, 15, 8), now)).toBeCloseTo(4, 5);
    // Running since yesterday: only the post-midnight part counts.
    expect(todayHours([], true, t(2026, 5, 14, 22), now)).toBeCloseTo(12, 5);
  });
});

describe("splitByDay", () => {
  it("cuts a midnight-crossing session into two flagged segments", () => {
    const segments = splitByDay(iv({ start: t(2026, 5, 14, 23), end: t(2026, 5, 15, 1) }));
    expect(segments).toHaveLength(2);
    expect(segments[0]).toMatchObject({ continuesFromPrevDay: false, continuesNextDay: true });
    expect(segments[1]).toMatchObject({ continuesFromPrevDay: true, continuesNextDay: false });
    // The boundary is midnight of the second day.
    expect(segments[0].end).toBe(t(2026, 5, 15, 0));
    expect(segments[1].start).toBe(t(2026, 5, 15, 0));
  });

  it("returns a single segment for a same-day session", () => {
    expect(splitByDay(iv({ start: t(2026, 5, 15, 9), end: t(2026, 5, 15, 11) }))).toHaveLength(1);
  });

  it("returns nothing for a zero-length or inverted session", () => {
    expect(splitByDay(iv({ start: 500, end: 500 }))).toEqual([]);
    expect(splitByDay(iv({ start: 500, end: 100 }))).toEqual([]);
  });
});

describe("dayFraction / addDays (DST-safe positioning)", () => {
  it("maps a day's own midnight to 0 and the next midnight to 1", () => {
    const dayStart = startOfDay(new Date(t(2026, 5, 15)));
    expect(dayFraction(dayStart.getTime(), dayStart)).toBe(0);
    const nextMidnight = addDays(dayStart, 1).getTime();
    expect(dayFraction(nextMidnight, dayStart)).toBe(1);
  });

  it("keeps the wall-clock time when adding days (this is what makes DST safe)", () => {
    const d = new Date(2026, 2, 1, 9, 30); // near the spring-forward window
    const later = addDays(d, 14);
    expect(later.getHours()).toBe(9);
    expect(later.getMinutes()).toBe(30);
  });
});

describe("tagHues", () => {
  it("assigns hues by order of first use, independent of array order", () => {
    const sessions = [
      iv({ id: "1", tag: "late", start: 100 }),
      iv({ id: "2", tag: "early", start: 50 }),
    ];
    const hues = tagHues(sessions);
    const reversed = tagHues([...sessions].reverse());
    // "early" was used first (start 50), so it takes the first hue.
    expect(hues.get("early")).toBe(210);
    expect(hues.get("late")).toBe(30);
    expect([...reversed.entries()]).toEqual([...hues.entries()]);
  });

  it("gives an unsaved running tag the next free hue", () => {
    const hues = tagHues([iv({ tag: "A", start: 100 })], "B", 200);
    expect(hues.get("A")).toBe(210);
    expect(hues.get("B")).toBe(30);
  });

  it("wraps around once the palette is exhausted", () => {
    const many = Array.from({ length: 13 }, (_, i) =>
      iv({ id: String(i), tag: `t${i}`, start: i }),
    );
    const hues = tagHues(many);
    expect(hues.get("t12")).toBe(hues.get("t0")); // 13th reuses the first hue
  });
});

describe("tagTotals", () => {
  it("sums per tag, largest first, with untagged last", () => {
    const seg = (over: Partial<DaySegment>): DaySegment => ({
      start: 0,
      end: 0,
      isLive: false,
      continuesFromPrevDay: false,
      continuesNextDay: false,
      sourceId: "x",
      sourceStart: 0,
      ...over,
    });
    const HOUR = 3600 * 1000;
    const totals = tagTotals([
      seg({ tag: "a", start: 0, end: 2 * HOUR }),
      seg({ tag: "b", start: 0, end: 1 * HOUR }),
      seg({ start: 0, end: 3 * HOUR }), // untagged, largest but sorts last
    ]);
    expect(totals.map((x) => x.tag)).toEqual(["a", "b", UNTAGGED]);
    expect(totals[0].hours).toBeCloseTo(2, 5);
  });
});

describe("normalizeTag", () => {
  it("trims, and turns blank into undefined (never an empty string)", () => {
    expect(normalizeTag("  focus  ")).toBe("focus");
    expect(normalizeTag("   ")).toBeUndefined();
    expect(normalizeTag("")).toBeUndefined();
  });
});

describe("loadState", () => {
  const store = new Map<string, string>();

  beforeEach(() => {
    store.clear();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
      clear: () => store.clear(),
    });
  });

  afterEach(() => vi.unstubAllGlobals());

  it("backfills id and updatedAt on a v2 save that predates them", () => {
    store.set(
      "workjournal.tracker",
      JSON.stringify({
        version: 2,
        isWorking: false,
        startTime: 0,
        intervals: [{ start: 100, end: 200 }],
        currentTag: "",
      }),
    );
    const state = loadState();
    expect(state.intervals).toHaveLength(1);
    expect(typeof state.intervals[0].id).toBe("string");
    expect(state.intervals[0].updatedAt).toBe(200); // falls back to `end`
  });

  it("discards a pre-v2 or corrupt save", () => {
    store.set("workjournal.tracker", JSON.stringify({ version: 1, total: 5 }));
    expect(loadState().intervals).toEqual([]);
    store.set("workjournal.tracker", "not json");
    expect(loadState().intervals).toEqual([]);
  });
});
