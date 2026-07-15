import { useEffect, useState } from "react";

import { loadState, saveState, totalHours, type Interval } from "../lib/intervals";
import WeekCalendar from "./WeekCalendar";

const Tracker = () => {
  const initial = loadState();
  const [isWorking, setIsWorking] = useState(initial.isWorking);
  const [intervals, setIntervals] = useState<Interval[]>(initial.intervals);
  const [startTime, setStartTime] = useState(initial.startTime);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    saveState({ version: 2, isWorking, startTime, intervals });
  }, [isWorking, startTime, intervals]);

  useEffect(() => {
    if (!isWorking) return;
    // Display is hours to 2 decimals, so it only changes every 0.01h = 36s.
    const id = setInterval(() => setNow(Date.now()), 36000);
    return () => clearInterval(id);
  }, [isWorking]);

  const displayTime = totalHours(intervals, isWorking, startTime, now);

  const handleClick = () => {
    if (isWorking) {
      const end = Date.now();
      if (end > startTime) setIntervals([...intervals, { start: startTime, end }]);
      setStartTime(0);
    } else {
      const start = Date.now();
      setStartTime(start);
      setNow(start);
    }
    setIsWorking(!isWorking);
  };

  return (
    <div className="tracker">
      <p>Time: {displayTime.toFixed(2)}h</p>
      <button onClick={handleClick} className="counter">{isWorking ? "Stop" : "Start"}</button>
      <WeekCalendar
        intervals={intervals}
        isWorking={isWorking}
        startTime={startTime}
        now={now}
      />
    </div>
  );
};

export default Tracker;
