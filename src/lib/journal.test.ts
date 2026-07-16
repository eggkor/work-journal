import { describe, expect, it } from "vitest";

import type { Interval } from "./intervals";
import {
  buildExport,
  exportFilename,
  mergeIntervals,
  parseJournal,
  planImport,
  SCHEMA_VERSION,
  serializeExport,
} from "./journal";

const iv = (over: Partial<Interval> = {}): Interval => ({
  id: "a",
  start: 1000,
  end: 2000,
  updatedAt: 2000,
  ...over,
});

/** A well-formed export file as a JSON string, with fields overridable. */
const file = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    app: "workjournal",
    schema: SCHEMA_VERSION,
    exportedAt: 0,
    intervals: [],
    ...over,
  });

describe("buildExport / serializeExport", () => {
  it("sorts intervals by start", () => {
    const out = buildExport([iv({ id: "b", start: 300 }), iv({ id: "a", start: 100 })]);
    expect(out.intervals.map((i) => i.id)).toEqual(["a", "b"]);
    expect(out.app).toBe("workjournal");
    expect(out.schema).toBe(SCHEMA_VERSION);
  });

  it("serializes to pretty JSON with a trailing newline", () => {
    const text = serializeExport([iv()]);
    expect(text.endsWith("\n")).toBe(true);
    expect(JSON.parse(text).app).toBe("workjournal");
  });
});

describe("exportFilename", () => {
  it("zero-pads month and day", () => {
    expect(exportFilename(new Date(2026, 0, 5))).toBe("workjournal-2026-01-05.json");
  });
});

describe("parseJournal", () => {
  it("rejects non-JSON", () => {
    const r = parseJournal("not json {");
    expect(r).toEqual({ ok: false, error: "That file isn't valid JSON." });
  });

  it("rejects a file that isn't a Work Journal export", () => {
    expect(parseJournal(file({ app: "other" }))).toMatchObject({ ok: false });
    expect(parseJournal("[]")).toMatchObject({ ok: false });
  });

  it("rejects a missing schema version", () => {
    const r = parseJournal(file({ schema: undefined }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("schema version") });
  });

  it("rejects a file from a newer schema", () => {
    const r = parseJournal(file({ schema: SCHEMA_VERSION + 1 }));
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("newer version") });
  });

  it("rejects when intervals is not an array", () => {
    expect(parseJournal(file({ intervals: 5 }))).toMatchObject({ ok: false });
  });

  it("rejects the whole file on any malformed row", () => {
    expect(parseJournal(file({ intervals: [42] }))).toMatchObject({
      ok: false,
      error: "Session 1 isn't readable.",
    });
    expect(parseJournal(file({ intervals: [{ start: 5, end: 5 }] }))).toMatchObject({
      ok: false,
      error: "Session 1 ends before it starts.",
    });
    expect(
      parseJournal(file({ intervals: [{ start: 1, end: 2, tag: 9 }] })),
    ).toMatchObject({ ok: false, error: "Session 1 has an invalid tag." });
  });

  it("rejects duplicate ids", () => {
    const r = parseJournal(
      file({
        intervals: [
          { id: "x", start: 1, end: 2 },
          { id: "x", start: 3, end: 4 },
        ],
      }),
    );
    expect(r).toMatchObject({ ok: false, error: expect.stringContaining("duplicate") });
  });

  it("accepts a hand-written file, backfilling id and updatedAt", () => {
    const r = parseJournal(file({ intervals: [{ start: 100, end: 200, tag: "x" }] }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.intervals).toHaveLength(1);
    expect(typeof r.intervals[0].id).toBe("string");
    expect(r.intervals[0].id).not.toBe("");
    expect(r.intervals[0].updatedAt).toBe(200); // falls back to `end`
    expect(r.intervals[0].tag).toBe("x");
  });
});

describe("mergeIntervals", () => {
  it("keeps the newer updatedAt per id", () => {
    const local = [iv({ id: "1", end: 2000, updatedAt: 100 })];
    const incoming = [iv({ id: "1", end: 9000, updatedAt: 500 })];
    expect(mergeIntervals(local, incoming)[0].end).toBe(9000);
  });

  it("breaks ties in favour of the local copy", () => {
    const local = [iv({ id: "1", end: 2000, updatedAt: 100 })];
    const incoming = [iv({ id: "1", end: 9000, updatedAt: 100 })];
    expect(mergeIntervals(local, incoming)[0].end).toBe(2000);
  });

  it("is idempotent — re-importing the same file changes nothing", () => {
    const local = [iv({ id: "1", start: 1 }), iv({ id: "2", start: 2 })];
    const incoming = [iv({ id: "1", start: 1 }), iv({ id: "3", start: 3 })];
    const once = mergeIntervals(local, incoming);
    const twice = mergeIntervals(once, incoming);
    expect(twice).toEqual(once);
  });
});

describe("planImport", () => {
  it("classifies a mixed batch", () => {
    const local = [
      iv({ id: "A", start: 100, end: 200, tag: "x", updatedAt: 200 }),
      iv({ id: "B", start: 100, end: 200, tag: "x", updatedAt: 500 }),
      iv({ id: "C", start: 100, end: 200, tag: "x", updatedAt: 500 }),
    ];
    const incoming = [
      iv({ id: "A", start: 100, end: 200, tag: "x", updatedAt: 999 }), // same content -> unchanged
      iv({ id: "B", start: 100, end: 300, tag: "x", updatedAt: 600 }), // differs, newer -> updated
      iv({ id: "C", start: 100, end: 300, tag: "x", updatedAt: 100 }), // differs, older -> stale
      iv({ id: "D", start: 1, end: 2, updatedAt: 2 }), // new -> added
    ];
    expect(planImport(local, incoming)).toMatchObject({
      added: 1,
      unchanged: 1,
      updated: 1,
      stale: 1,
      localTotal: 3,
    });
  });
});
