"use client";

export type Status = "studying" | "break" | "idle";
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

/** Reads your personal timer (saved by the focus timer page) to work out what you're doing. */
export function readMyStatus(): MyStatus {
  try {
    const t = JSON.parse(localStorage.getItem(TIMER_KEY) || "null");
    if (t?.running && t.endAt && t.endAt > Date.now())
      return { status: t.phase === "focus" ? "studying" : "break", subject: t.phase === "focus" ? t.subject || "" : "", endAt: t.endAt };
  } catch {}
  return { status: "idle", subject: "", endAt: null };
}
