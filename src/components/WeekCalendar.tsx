import { useEffect, useMemo, useRef, useState } from "react";

import {
  addDays,
  dayFraction,
  hoursOf,
  segmentsForWeek,
  startOfDay,
  startOfWeek,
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

const tooltip = (segment: DaySegment) => {
  const span = `${timeLabel(segment.start)} – ${timeLabel(segment.end)}`;
  const duration = `${hoursOf(segment).toFixed(2)}h`;
  const notes = [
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
};

const WeekCalendar = ({ intervals, isWorking, startTime, now }: Props) => {
  const [weekStart, setWeekStart] = useState(() => startOfWeek(new Date()));
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = INITIAL_HOUR * HOUR_HEIGHT;
  }, []);

  const days = useMemo(
    () => DAY_OFFSETS.map((offset) => addDays(weekStart, offset)),
    [weekStart],
  );

  const segments = useMemo(
    () => segmentsForWeek(intervals, weekStart, isWorking, startTime, now),
    [intervals, weekStart, isWorking, startTime, now],
  );

  const segmentsByDay = useMemo(
    () =>
      days.map((day) => {
        const dayEnd = addDays(day, 1).getTime();
        return segments.filter((s) => s.start >= day.getTime() && s.start < dayEnd);
      }),
    [days, segments],
  );

  const today = startOfDay(new Date()).getTime();
  const isCurrentWeek = weekStart.getTime() === startOfWeek(new Date()).getTime();

  const weekLabel = `${weekStart.toLocaleDateString([], { day: "numeric", month: "short" })} – ${addDays(
    weekStart,
    6,
  ).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}`;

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
                return (
                  <div
                    key={segment.start}
                    className={`interval-block${segment.isLive ? " is-live" : ""}`}
                    style={{ top: `${top * 100}%`, height: `${(bottom - top) * 100}%` }}
                    title={tooltip(segment)}
                  >
                    <span className="interval-time">{timeLabel(segment.start)}</span>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default WeekCalendar;
