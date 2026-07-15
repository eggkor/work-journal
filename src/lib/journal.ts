import { newId, type Interval } from "./intervals";

/**
 * Version of the *file* format, deliberately separate from the localStorage
 * `version`. A file outlives the browser that wrote it and is the contract a
 * future backend will read, so it gets to change independently.
 */
export const SCHEMA_VERSION = 1;

const APP = "workjournal";

export type JournalFile = {
  app: typeof APP;
  schema: number;
  exportedAt: number;
  intervals: Interval[];
};

export const buildExport = (intervals: Interval[]): JournalFile => ({
  app: APP,
  schema: SCHEMA_VERSION,
  exportedAt: Date.now(),
  intervals: [...intervals].sort((a, b) => a.start - b.start),
});

export const serializeExport = (intervals: Interval[]) =>
  `${JSON.stringify(buildExport(intervals), null, 2)}\n`;

const pad = (n: number) => String(n).padStart(2, "0");

export const exportFilename = (date = new Date()) =>
  `workjournal-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;

export type ParseResult =
  | { ok: true; intervals: Interval[]; exportedAt: number }
  | { ok: false; error: string };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

/**
 * Parse an export file. This is untrusted input — a hand-edited or truncated
 * file must fail with a readable reason rather than land half-parsed in the
 * journal, so anything malformed rejects the whole file rather than importing
 * the salvageable rows.
 */
export const parseJournal = (text: string): ParseResult => {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, error: "That file isn't valid JSON." };
  }

  if (!isObject(data)) return { ok: false, error: "That file isn't a Work Journal export." };
  if (data.app !== APP) {
    return { ok: false, error: "That file isn't a Work Journal export." };
  }
  if (!isFiniteNumber(data.schema)) {
    return { ok: false, error: "That export is missing its schema version." };
  }
  if (data.schema > SCHEMA_VERSION) {
    return {
      ok: false,
      error: `That export is from a newer version of Work Journal (schema ${data.schema}, this app reads ${SCHEMA_VERSION}).`,
    };
  }
  if (!Array.isArray(data.intervals)) {
    return { ok: false, error: "That export has no sessions in it." };
  }

  const intervals: Interval[] = [];
  for (const [index, raw] of data.intervals.entries()) {
    const at = `Session ${index + 1}`;
    if (!isObject(raw)) return { ok: false, error: `${at} isn't readable.` };
    if (!isFiniteNumber(raw.start) || !isFiniteNumber(raw.end)) {
      return { ok: false, error: `${at} has a missing or invalid start/end time.` };
    }
    if (raw.end <= raw.start) {
      return { ok: false, error: `${at} ends before it starts.` };
    }
    if (raw.tag !== undefined && typeof raw.tag !== "string") {
      return { ok: false, error: `${at} has an invalid tag.` };
    }
    if (raw.id !== undefined && typeof raw.id !== "string") {
      return { ok: false, error: `${at} has an invalid id.` };
    }
    if (raw.updatedAt !== undefined && !isFiniteNumber(raw.updatedAt)) {
      return { ok: false, error: `${at} has an invalid updatedAt.` };
    }
    intervals.push({
      // Tolerate files without id/updatedAt so a hand-written one still imports.
      id: typeof raw.id === "string" && raw.id ? raw.id : newId(),
      start: raw.start,
      end: raw.end,
      ...(raw.tag ? { tag: raw.tag } : {}),
      updatedAt: isFiniteNumber(raw.updatedAt) ? raw.updatedAt : raw.end,
    });
  }

  const ids = new Set(intervals.map((i) => i.id));
  if (ids.size !== intervals.length) {
    return { ok: false, error: "That export contains duplicate session ids." };
  }

  return {
    ok: true,
    intervals,
    exportedAt: isFiniteNumber(data.exportedAt) ? data.exportedAt : 0,
  };
};

const sameContent = (a: Interval, b: Interval) =>
  a.start === b.start && a.end === b.end && (a.tag ?? "") === (b.tag ?? "");

export type ImportPlan = {
  incoming: Interval[];
  /** Not in the journal yet. */
  added: number;
  /** Already present and identical — re-importing changes nothing. */
  unchanged: number;
  /** Present but differs, and the file's copy is newer: merge takes it. */
  updated: number;
  /** Present but differs, and the local copy is newer: merge keeps local. */
  stale: number;
  /** What a Replace would throw away. */
  localTotal: number;
};

export const planImport = (local: Interval[], incoming: Interval[]): ImportPlan => {
  const byId = new Map(local.map((i) => [i.id, i]));
  let added = 0;
  let unchanged = 0;
  let updated = 0;
  let stale = 0;

  for (const inc of incoming) {
    const current = byId.get(inc.id);
    if (!current) added++;
    else if (sameContent(current, inc)) unchanged++;
    else if (inc.updatedAt > current.updatedAt) updated++;
    else stale++;
  }

  return { incoming, added, unchanged, updated, stale, localTotal: local.length };
};

/**
 * Merge by id, newest `updatedAt` winning. Ties keep the local copy, which
 * makes the merge idempotent: importing the same file twice is a no-op.
 */
export const mergeIntervals = (local: Interval[], incoming: Interval[]): Interval[] => {
  const byId = new Map(local.map((i) => [i.id, i]));
  for (const inc of incoming) {
    const current = byId.get(inc.id);
    if (!current || inc.updatedAt > current.updatedAt) byId.set(inc.id, inc);
  }
  return [...byId.values()].sort((a, b) => a.start - b.start);
};
