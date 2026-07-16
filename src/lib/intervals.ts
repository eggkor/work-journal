const STORAGE_KEY = "workjournal.tracker";

const MS_PER_HOUR = 3600 * 1000;

/**
 * A work session, as epoch milliseconds. `tag` is absent when untagged.
 *
 * `id` is the identity used to merge journals and, later, to sync rows; `start`
 * is not, because merging two devices can legitimately produce two different
 * sessions that began at the same instant. `updatedAt` is the tie-breaker when
 * both sides changed the same session.
 */
export type Interval = {
  id: string;
  start: number;
  end: number;
  tag?: string;
  updatedAt: number;
};

/** The running session's stand-in id: it has no row until Stop commits it. */
export const LIVE_ID = "live";

/** randomUUID needs a secure context; fall back so http:// hosts still work. */
export const newId = (): string =>
  globalThis.crypto?.randomUUID?.() ??
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

export type TrackerState = {
  version: 2;
  isWorking: boolean;
  /** 0 when not working. */
  startTime: number;
  /** Completed sessions only; the running one lives in startTime. */
  intervals: Interval[];
  /** Tag of the running session, kept here so a mid-session reload retains it. */
  currentTag: string;
};

const emptyState = (): TrackerState => ({
  version: 2,
  isWorking: false,
  startTime: 0,
  intervals: [],
  currentTag: "",
});

/** Empty/whitespace tags are stored as absent rather than "". */
export const normalizeTag = (tag: string): string | undefined => tag.trim() || undefined;

export const UNTAGGED = "(untagged)";

/** Anything with a start and end: an Interval, a DaySegment, a bare span. */
type Span = { start: number; end: number };

export const hoursOf = ({ start, end }: Span) => (end - start) / MS_PER_HOUR;

/** Hours of a span that fall within [from, to); 0 if it lies wholly outside. */
const hoursWithin = ({ start, end }: Span, from: number, to: number) => {
  const clippedStart = Math.max(start, from);
  const clippedEnd = Math.min(end, to);
  return clippedEnd > clippedStart ? hoursOf({ start: clippedStart, end: clippedEnd }) : 0;
};

/**
 * Hours worked on the calendar day containing `now`, counting only the portion
 * of each session that falls within today — a session crossing midnight
 * contributes just its part after 00:00. The running session is clipped too.
 */
export const todayHours = (
  intervals: Interval[],
  isWorking: boolean,
  startTime: number,
  now: number,
) => {
  const from = startOfDay(new Date(now)).getTime();
  const to = addDays(new Date(from), 1).getTime();
  const completed = intervals.reduce((sum, i) => sum + hoursWithin(i, from, to), 0);
  return isWorking ? completed + hoursWithin({ start: startTime, end: now }, from, to) : completed;
};

export const startOfDay = (date: Date) =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate());

/** Keeps the time of day, so DST transitions shift the wall clock, not the date. */
export const addDays = (date: Date, days: number) =>
  new Date(
    date.getFullYear(),
    date.getMonth(),
    date.getDate() + days,
    date.getHours(),
    date.getMinutes(),
    date.getSeconds(),
    date.getMilliseconds(),
  );

/** Local Monday 00:00 of the week containing `date`. */
export const startOfWeek = (date: Date) => {
  const day = startOfDay(date);
  return addDays(day, -((day.getDay() + 6) % 7));
};

/**
 * A slice of an interval that falls within a single calendar day. A session
 * running 23:00 -> 01:00 becomes two, so each can be drawn in its own column.
 */
export type DaySegment = {
  start: number;
  end: number;
  isLive: boolean;
  continuesFromPrevDay: boolean;
  continuesNextDay: boolean;
  tag?: string;
  /** Id of the interval this was split from — the identity used to retag it. */
  sourceId: string;
  /** Start of that interval, for labelling the segment's parent session. */
  sourceStart: number;
};

export const splitByDay = (interval: Interval, isLive = false): DaySegment[] => {
  const { start, end, tag, id } = interval;
  if (!(end > start)) return [];

  const segments: DaySegment[] = [];
  let cursor = start;
  while (cursor < end) {
    const nextMidnight = addDays(startOfDay(new Date(cursor)), 1).getTime();
    const segmentEnd = Math.min(nextMidnight, end);
    segments.push({
      start: cursor,
      end: segmentEnd,
      isLive,
      continuesFromPrevDay: cursor > start,
      continuesNextDay: segmentEnd < end,
      tag,
      sourceId: id,
      sourceStart: start,
    });
    cursor = segmentEnd;
  }
  return segments;
};

/**
 * Every segment to draw for the week beginning at `weekStart`, including the
 * in-progress session (as a segment ending at `now`) when the timer is running.
 */
export const segmentsForWeek = (
  intervals: Interval[],
  weekStart: Date,
  isWorking: boolean,
  startTime: number,
  now: number,
  currentTag = "",
): DaySegment[] => {
  const from = weekStart.getTime();
  const to = addDays(weekStart, 7).getTime();

  const all = intervals.flatMap((interval) => splitByDay(interval));
  if (isWorking) {
    all.push(
      ...splitByDay(
        {
          id: LIVE_ID,
          start: startTime,
          end: now,
          tag: normalizeTag(currentTag),
          updatedAt: now,
        },
        true,
      ),
    );
  }

  return all.filter((segment) => segment.start < to && segment.end > from);
};

/**
 * The 12 hues 30° apart, so any two are >=30° apart by construction rather than
 * by eye. Ordered to give strong contrast between consecutively-assigned tags.
 */
const TAG_HUES = [210, 30, 120, 300, 60, 240, 330, 150, 270, 90, 180, 0];

/**
 * Hue per tag, assigned in order of first use.
 *
 * Hashing the tag text instead would be stateless, but any hash collides: with
 * a 12-hue palette and 8 tags a shared colour is near-certain, and hashing to
 * `% 360` merely trades collisions for near-misses (337 vs 341 both read pink).
 * Ordering by first use keeps colours *both* distinct and stable — a tag's
 * first use never changes, so its colour never changes, and a new tag simply
 * takes the next free hue. Only past `TAG_HUES.length` distinct tags do colours
 * repeat, and the labels disambiguate.
 *
 * Derive this from *all* intervals, never a single week, or a tag would change
 * colour as you page between weeks.
 */
export const tagHues = (intervals: Interval[], currentTag = "", startTime = 0) => {
  const firstUse = new Map<string, number>();
  for (const { tag, start } of intervals) {
    if (!tag) continue;
    const seen = firstUse.get(tag);
    if (seen === undefined || start < seen) firstUse.set(tag, start);
  }

  // An unsaved running tag is newest, so it sorts last and takes the next hue.
  const live = normalizeTag(currentTag);
  if (live && !firstUse.has(live)) {
    firstUse.set(live, startTime || Number.MAX_SAFE_INTEGER);
  }

  return new Map(
    [...firstUse.entries()]
      .sort(([aTag, aStart], [bTag, bStart]) => aStart - bStart || aTag.localeCompare(bTag))
      .map(([tag], index) => [tag, TAG_HUES[index % TAG_HUES.length]] as const),
  );
};

/** Hours per tag for the given segments, largest first. Untagged sorts last. */
export const tagTotals = (segments: DaySegment[]) => {
  const totals = new Map<string, number>();
  for (const segment of segments) {
    const key = segment.tag ?? UNTAGGED;
    totals.set(key, (totals.get(key) ?? 0) + hoursOf(segment));
  }
  return [...totals.entries()]
    .map(([tag, hours]) => ({ tag, hours }))
    .sort((a, b) => {
      if (a.tag === UNTAGGED) return 1;
      if (b.tag === UNTAGGED) return -1;
      return b.hours - a.hours;
    });
};

/** Every tag used so far, for input autocomplete. */
export const knownTags = (intervals: Interval[]) =>
  [...new Set(intervals.map((i) => i.tag).filter((t): t is string => Boolean(t)))].sort();

/** Fraction of the day (0-1) at which a timestamp falls, DST-aware. */
export const dayFraction = (timestamp: number, dayStart: Date) => {
  const dayLength = addDays(dayStart, 1).getTime() - dayStart.getTime();
  return (timestamp - dayStart.getTime()) / dayLength;
};

export const loadState = (): TrackerState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();
    const parsed = JSON.parse(raw) as Partial<TrackerState>;
    // Pre-calendar saves stored only an accumulated total with no timestamps,
    // so there is nothing to place on the calendar: start over.
    if (parsed.version !== 2 || !Array.isArray(parsed.intervals)) return emptyState();
    return {
      version: 2,
      isWorking: Boolean(parsed.isWorking),
      startTime: parsed.startTime ?? 0,
      // id/updatedAt were added after v2 shipped. Backfill rather than discard:
      // `end` is the best available proxy for when a session was last touched.
      intervals: parsed.intervals.map((interval) => ({
        ...interval,
        id: interval.id ?? newId(),
        updatedAt: interval.updatedAt ?? interval.end,
      })),
      // Tags were added after v2 shipped; older v2 saves simply have none.
      currentTag: parsed.currentTag ?? "",
    };
  } catch {
    // ignore corrupt/unavailable storage and fall back to defaults
    return emptyState();
  }
};

export const saveState = (state: TrackerState) => {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore unavailable storage
  }
};
