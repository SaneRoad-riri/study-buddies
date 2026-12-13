"use client";

import { useEffect, useState } from "react";

/** online = site open, no timer running. idle = site open but hidden or untouched for a while (shown as sleeping). */
export type Status = "studying" | "break" | "online" | "idle";
export type MyStatus = { status: Status; subject: string; endAt: number | null };
export type Buddy = MyStatus & {
  key: string;
  name: string;
  avatar: string | null;
  emoji: string | null;
  accent: string | null;
};

export const TIMER_KEY = "sb-timer";
export const TIMER_EVENT = "sb-timer-change";

/** No taps, clicks or keys for this long and you show as sleeping. */
export const AWAY_AFTER = 10 * 60_000;

/** Reads your personal timer (saved by the focus timer page) to work out what you're doing. */
export function readMyStatus(away = false): MyStatus {
  try {
    const t = JSON.parse(localStorage.getItem(TIMER_KEY) || "null");
    if (t?.running && t.endAt && t.endAt > Date.now())
      return { status: t.phase === "focus" ? "studying" : "break", subject: t.phase === "focus" ? t.subject || "" : "", endAt: t.endAt };
  } catch {}
  return { status: away ? "idle" : "online", subject: "", endAt: null };
}

/** The current time, ticking every `every` ms, for labels like "Last seen 5m ago". */
export function useNow(every = 30_000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), every);
    return () => clearInterval(id);
  }, [every]);
  return now;
}
