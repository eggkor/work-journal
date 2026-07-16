import { useEffect, useMemo, useRef, useState } from "react";

import {
  addDays,
  dayFraction,
  hoursOf,
  segmentsForWeek,
  startOfDay,
  startOfWeek,
  tagTotals,
  UNTAGGED,
  type DaySegment,
  type Interval,
} from "../lib/intervals";

/** Row height in px. Lives here because the mount-time scroll needs it too. */
const HOUR_HEIGHT = 48;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const DAY_OFFSETS = Array.from({ length: 7 }, (_, day) => day);
/** Work usually starts mid-morning, so open the grid there rather than at 00:00. */
const INITIAL_HOUR = 7;

const timeLabel = (timestamp: number) =>
  new Date(timestamp).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

const pad = (value: number) => String(value).padStart(2, "0");

/** Epoch ms -> the "YYYY-MM-DDTHH:mm" a datetime-local input expects, in local time. */
const toInputValue = (timestamp: number) => {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(
    date.getHours(),
  )}:${pad(date.getMinutes())}`;
};

/** Parse a datetime-local value as local time; NaN when empty or malformed. */
const fromInputValue = (value: string) => new Date(value).getTime();

const tooltip = (segment: DaySegment) => {
  const span = `${timeLabel(segment.start)} – ${timeLabel(segment.end)}`;
  const duration = `${hoursOf(segment).toFixed(2)}h`;
  const notes = [
    segment.tag,
    segment.continuesFromPrevDay && "continued from the previous day",
    segment.continuesNextDay && "continues into the next day",
    segment.isLive && "in progress",
  ].filter(Boolean);
  return notes.length
    ? `${span} (${duration}) · ${notes.join(", ")}`
    : `${span} (${duration})`;
};

type Props = {
  intervals: Interval[];
  isWorking: boolean;
  startTime: number;
  now: number;
  currentTag: string;
  knownTags: string[];
  /** Tag -> hue, from the owner so colours are consistent across weeks. */
  hues: Map<string, number>;
  onRetag: (sourceId: string, tag: string) => void;
  onReschedule: (sourceId: string, start: number, end: number) => void;
};

const WeekCalendar = ({
  intervals,
  isWorking,
  startTime,
  now,
  currentTag,
  knownTags,
  hues,
  onRetag,
  onReschedule,
}: Props) => {
  /** Blocks are tinted by tag; untagged ones fall back to the app accent. */
  const hueStyle = (tag: string | undefined) => {
    const hue = tag ? hues.get(tag) : undefined;
    return hue === undefined ? undefined : ({ "--tag-hue": hue } as React.CSSProperties);
  };

  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const [editing, setEditing] = useState<DaySegment | null>(null);
  const [draft, setDraft] = useState("");
  const [startDraft, setStartDraft] = useState("");
  const [endDraft, setEndDraft] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = INITIAL_HOUR * HOUR_HEIGHT;
  }, []);

  const days = useMemo(
    () => DAY_OFFSETS.map((offset) => addDays(weekStart, offset)),
    [weekStart],
  );

  const segments = useMemo(
    () => segmentsForWeek(intervals, weekStart, isWorking, startTime, now, currentTag),
    [intervals, weekStart, isWorking, startTime, now, currentTag],
  );

  const segmentsByDay = useMemo(
    () =>
      days.map((day) => {
        const dayEnd = addDays(day, 1).getTime();
        return segments.filter((s) => s.start >= day.getTime() && s.start < dayEnd);
      }),
    [days, segments],
  );

  const totals = useMemo(() => tagTotals(segments), [segments]);

  const today = startOfDay(new Date()).getTime();
  const isCurrentWeek = weekStart.getTime() === startOfWeek(new Date()).getTime();

  const weekLabel = `${weekStart.toLocaleDateString([], { day: "numeric", month: "short" })} – ${addDays(
    weekStart,
    6,
  ).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;

  // The clicked block is only a day-segment; times are edited on the whole
  // source interval, which the live session doesn't have until Stop.
  const editingInterval = editing
    ? intervals.find((interval) => interval.id === editing.sourceId)
    : undefined;

  const startMs = fromInputValue(startDraft);
  const endMs = fromInputValue(endDraft);
  const timesValid = Number.isFinite(startMs) && Number.isFinite(endMs) && endMs > startMs;

  const openEditor = (segment: DaySegment) => {
    setEditing(segment);
    setDraft(segment.tag ?? "");
    const interval = intervals.find((i) => i.id === segment.sourceId);
    setStartDraft(interval ? toInputValue(interval.start) : "");
    setEndDraft(interval ? toInputValue(interval.end) : "");
  };

  const closeEditor = () => setEditing(null);

  const saveEditor = () => {
    if (!editing) return;
    if (editingInterval) {
      const changed =
        startDraft !== toInputValue(editingInterval.start) ||
        endDraft !== toInputValue(editingInterval.end);
      if (changed) {
        if (!timesValid) return; // keep the editor open so the times can be fixed
        onReschedule(editing.sourceId, startMs, endMs);
      }
    }
    onRetag(editing.sourceId, draft);
    closeEditor();
  };

  return (
    <div className="week-calendar">
      <div className="week-toolbar">
        <button
          type="button"
          aria-label="Previous week"
          onClick={() => setWeekStart(addDays(weekStart, -7))}
        >
          ‹
        </button>
        <span className="week-label">{weekLabel}</span>
        <button
          type="button"
          aria-label="Next week"
          onClick={() => setWeekStart(addDays(weekStart, 7))}
        >
          ›
        </button>
        <button
          type="button"
          className="week-today"
          disabled={isCurrentWeek}
          onClick={() => setWeekStart(startOfWeek(new Date()))}
        >
          Today
        </button>
      </div>

      {editing && (
        <div className="tag-editor">
          <span className="tag-editor-label">
            {new Date(editing.sourceStart).toLocaleDateString([], {
              weekday: "short",
              day: "numeric",
              month: "short",
            })}
            {!editingInterval && (
              <>
                {" · "}
                {timeLabel(editing.start)} – {timeLabel(editing.end)}
              </>
            )}
          </span>
          {editingInterval && (
            <>
              <label className="time-field">
                <span>Start</span>
                <input
                  type="datetime-local"
                  value={startDraft}
                  aria-label="Start time"
                  onChange={(event) => setStartDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") saveEditor();
                    if (event.key === "Escape") closeEditor();
                  }}
                />
              </label>
              <label className="time-field">
                <span>End</span>
                <input
                  type="datetime-local"
                  value={endDraft}
                  aria-label="End time"
                  onChange={(event) => setEndDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") saveEditor();
                    if (event.key === "Escape") closeEditor();
                  }}
                />
              </label>
            </>
          )}
          <input
            type="text"
            autoFocus
            list="calendar-tags"
            placeholder="Tag this session"
            value={draft}
            aria-label="Tag for this session"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") saveEditor();
              if (event.key === "Escape") closeEditor();
            }}
          />
          <datalist id="calendar-tags">
            {knownTags.map((tag) => (
              <option key={tag} value={tag} />
            ))}
          </datalist>
          <button
            type="button"
            onClick={saveEditor}
            disabled={Boolean(editingInterval) && !timesValid}
          >
            Save
          </button>
          <button type="button" onClick={closeEditor}>
            Cancel
          </button>
        </div>
      )}

      <div className="week-scroll" ref={scrollRef}>
        <div className="week-grid">
          <div className="gutter-head" />
          {days.map((day, index) => {
            const total = segmentsByDay[index].reduce((sum, s) => sum + hoursOf(s), 0);
            return (
              <div
                key={day.getTime()}
                className={`day-head${day.getTime() === today ? " is-today" : ""}`}
              >
                <span className="day-name">
                  {day.toLocaleDateString([], { weekday: "short" })}
                </span>
                <span className="day-date">{day.getDate()}</span>
                <span className="day-total">{total > 0 ? `${total.toFixed(2)}h` : "–"}</span>
              </div>
            );
          })}

          <div className="hour-gutter">
            {HOURS.map((hour) => (
              <div key={hour} className="hour-label" style={{ height: HOUR_HEIGHT }}>
                <span>{`${String(hour).padStart(2, "0")}:00`}</span>
              </div>
            ))}
          </div>

          {days.map((day, index) => (
            <div key={day.getTime()} className="day-column">
              {HOURS.map((hour) => (
                <div key={hour} className="hour-line" style={{ height: HOUR_HEIGHT }} />
              ))}
              {segmentsByDay[index].map((segment) => {
                const top = dayFraction(segment.start, day);
                const bottom = dayFraction(segment.end, day);
                const classes = [
                  "interval-block",
                  segment.isLive && "is-live",
                  !segment.tag && "is-untagged",
                  editing?.sourceId === segment.sourceId && "is-editing",
                ]
                  .filter(Boolean)
                  .join(" ");
                return (
                  <button
                    type="button"
                    key={segment.start}
                    className={classes}
                    style={{
                      top: `${top * 100}%`,
                      height: `${(bottom - top) * 100}%`,
                      ...hueStyle(segment.tag),
                    }}
                    title={tooltip(segment)}
                    onClick={() => openEditor(segment)}
                  >
                    <span className="interval-time">{timeLabel(segment.start)}</span>
                    {segment.tag && <span className="interval-tag">{segment.tag}</span>}
                  </button>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      {totals.length > 0 && (
        <ul className="tag-legend">
          {totals.map(({ tag, hours }) => (
            <li key={tag} className={tag === UNTAGGED ? "is-untagged" : undefined}>
              <span
                className="tag-swatch"
                style={tag === UNTAGGED ? undefined : hueStyle(tag)}
              />
              <span className="tag-name">{tag}</span>
              <span className="tag-hours">{hours.toFixed(2)}h</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};

export default WeekCalendar;
