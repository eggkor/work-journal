const STORAGE_KEY = "workjournal.tracker";

const MS_PER_HOUR = 3600 * 1000;

/** A work session, as epoch milliseconds. */
export type Interval = { start: number; end: number };

export type TrackerState = {
  version: 2;
  isWorking: boolean;
  /** 0 when not working. */
  startTime: number;
  /** Completed sessions only; the running one lives in startTime. */
  intervals: Interval[];
};

const emptyState = (): TrackerState => ({
  version: 2,
  isWorking: false,
  startTime: 0,
  intervals: [],
});

export const hoursOf = ({ start, end }: Interval) => (end - start) / MS_PER_HOUR;

export const totalHours = (
  intervals: Interval[],
  isWorking: boolean,
  startTime: number,
  now: number,
) => {
  const completed = intervals.reduce((sum, i) => sum + hoursOf(i), 0);
  return isWorking ? completed + hoursOf({ start: startTime, end: now }) : completed;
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
};

export const splitByDay = (interval: Interval, isLive = false): DaySegment[] => {
  const { start, end } = interval;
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
): DaySegment[] => {
  const from = weekStart.getTime();
  const to = addDays(weekStart, 7).getTime();

  const all = intervals.flatMap((interval) => splitByDay(interval));
  if (isWorking) all.push(...splitByDay({ start: startTime, end: now }, true));

  return all.filter((segment) => segment.start < to && segment.end > from);
};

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
      intervals: parsed.intervals,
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
