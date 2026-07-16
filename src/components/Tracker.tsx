import { useEffect, useMemo, useState } from "react";

import {
  knownTags,
  LIVE_ID,
  loadState,
  newId,
  normalizeTag,
  saveState,
  tagHues,
  todayHours,
  type Interval,
} from "../lib/intervals";
import JournalIO from "./JournalIO";
import WeekCalendar from "./WeekCalendar";

const Tracker = () => {
  const initial = loadState();
  const [isWorking, setIsWorking] = useState(initial.isWorking);
  const [intervals, setIntervals] = useState<Interval[]>(initial.intervals);
  const [startTime, setStartTime] = useState(initial.startTime);
  const [currentTag, setCurrentTag] = useState(initial.currentTag);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    saveState({ version: 2, isWorking, startTime, intervals, currentTag });
  }, [isWorking, startTime, intervals, currentTag]);

  useEffect(() => {
    if (!isWorking) return;
    // Display is hours to 2 decimals, so it only changes every 0.01h = 36s.
    const id = setInterval(() => setNow(Date.now()), 36000);
    return () => clearInterval(id);
  }, [isWorking]);

  const displayTime = todayHours(intervals, isWorking, startTime, now);
  const tags = knownTags(intervals);
  // Derived from every interval, not just the shown week, so colours hold still.
  const hues = useMemo(
    () => tagHues(intervals, currentTag, startTime),
    [intervals, currentTag, startTime],
  );

  const handleClick = () => {
    if (isWorking) {
      const end = Date.now();
      if (end > startTime) {
        setIntervals([
          ...intervals,
          { id: newId(), start: startTime, end, tag: normalizeTag(currentTag), updatedAt: end },
        ]);
      }
      setStartTime(0);
    } else {
      const start = Date.now();
      setStartTime(start);
      setNow(start);
    }
    setIsWorking(!isWorking);
  };

  // Functional updates so a single Save that both reschedules and retags
  // composes: each maps the *previous* intervals, not one stale snapshot.
  /** Retag by id: the running session if it matches, else a saved one. */
  const handleRetag = (sourceId: string, tag: string) => {
    if (sourceId === LIVE_ID) {
      setCurrentTag(tag);
      return;
    }
    setIntervals((prev) =>
      prev.map((interval) =>
        interval.id === sourceId
          ? { ...interval, tag: normalizeTag(tag), updatedAt: Date.now() }
          : interval,
      ),
    );
  };

  /** Move a saved session's start/end by id. The live session has no row yet. */
  const handleReschedule = (sourceId: string, start: number, end: number) => {
    setIntervals((prev) =>
      prev.map((interval) =>
        interval.id === sourceId
          ? { ...interval, start, end, updatedAt: Date.now() }
          : interval,
      ),
    );
  };

  return (
    <div className="tracker">
      <p>Worked hours today: {displayTime.toFixed(2)}h</p>
      <div className="tracker-controls">
        <input
          type="text"
          className="tag-input"
          list="tracker-tags"
          placeholder="What are you working on?"
          value={currentTag}
          onChange={(event) => setCurrentTag(event.target.value)}
          aria-label="Tag for this session"
        />
        <datalist id="tracker-tags">
          {tags.map((tag) => (
            <option key={tag} value={tag} />
          ))}
        </datalist>
        <button onClick={handleClick} className="counter">{isWorking ? "Stop" : "Start"}</button>
      </div>
      <WeekCalendar
        intervals={intervals}
        isWorking={isWorking}
        startTime={startTime}
        now={now}
        currentTag={currentTag}
        knownTags={tags}
        hues={hues}
        onRetag={handleRetag}
        onReschedule={handleReschedule}
      />
      <JournalIO
        intervals={intervals}
        isWorking={isWorking}
        onImport={(next) => setIntervals(next)}
      />
    </div>
  );
};

export default Tracker;
