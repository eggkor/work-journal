import { useEffect, useState } from "react";

const STORAGE_KEY = "workjournal.tracker";

type TrackerState = {
  isWorking: boolean;
  time: number;
  startTime: number;
};

const loadState = (): TrackerState => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return JSON.parse(raw) as TrackerState;
  } catch {
    // ignore corrupt/unavailable storage and fall back to defaults
  }
  return { isWorking: false, time: 0.0, startTime: 0 };
};

const Tracker = () => {
  const initial = loadState();
  const [isWorking, setIsWorking] = useState(initial.isWorking);
  const [time, setTime] = useState(initial.time);
  const [startTime, setStartTime] = useState(initial.startTime);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ isWorking, time, startTime }),
    );
  }, [isWorking, time, startTime]);

  useEffect(() => {
    if (!isWorking) return;
    // Display is hours to 2 decimals, so it only changes every 0.01h = 36s.
    const id = setInterval(() => setNow(Date.now()), 36000);
    return () => clearInterval(id);
  }, [isWorking]);

  const displayTime = isWorking
    ? time + (now - startTime) / (3600 * 1000)
    : time;

  const handleClick = () => {
    if (isWorking) {
      setTime(time + (Date.now() - startTime) / (3600 * 1000));
      setStartTime(0);
    } else {
      const start = Date.now();
      setStartTime(start);
      setNow(start);
    }
    setIsWorking(!isWorking);
  };

  return (
    <div>
      <p>Time: {displayTime.toFixed(2)}h</p>
      <button onClick={handleClick} className="counter">{isWorking ? "Stop" : "Start"}</button>
    </div>
  );
};

export default Tracker;
