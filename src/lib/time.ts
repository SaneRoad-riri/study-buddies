export function startOfWeek(d = new Date()) {
  const x = new Date(d);
  const day = (x.getDay() + 6) % 7; // Monday = 0
  x.setHours(0, 0, 0, 0);
  x.setDate(x.getDate() - day);
  return x;
}

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

export function dayKey(d: Date | string | number) {
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export function fmtMinutes(min: number) {
  const h = Math.floor(min / 60);
  const m = Math.round(min % 60);
  if (!h) return `${m}m`;
  return `${h}h ${m}m`;
}

/** Consecutive days with at least one session, ending today (or yesterday, so a streak isn't lost before you study today). */
export function streakFrom(dates: (Date | string)[]) {
  const days = new Set(dates.map(dayKey));
  const d = startOfDay();
  if (!days.has(dayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/** "just now", "5m ago", "3h ago", "yesterday", "4d ago", then a date. For "Last seen ...". */
export function agoText(iso: string | Date, now = Date.now()) {
  const t = new Date(iso).getTime();
  const min = Math.floor(Math.max(0, now - t) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min}m ago`;
  if (min < 24 * 60 && dayKey(t) === dayKey(now)) return `${Math.floor(min / 60)}h ago`;
  const days = Math.round((startOfDay(new Date(now)).getTime() - startOfDay(new Date(t)).getTime()) / 86_400_000);
  if (days <= 1) return min < 24 * 60 ? `${Math.floor(min / 60)}h ago` : "yesterday";
  if (days < 7) return `${days}d ago`;
  return new Date(t).toLocaleDateString(undefined, { month: "short", day: "numeric", ...(new Date(t).getFullYear() !== new Date(now).getFullYear() ? { year: "numeric" } : {}) });
}

/** Full date and time, for a tooltip. */
export function fullTime(iso: string | Date) {
  return new Date(iso).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
