"use client";

import { useMemo, useState } from "react";
import { Icon } from "@/components/Icon";
import { useMe } from "@/components/AppShell";
import { useMySessions } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { dayKey, fmtMinutes, startOfDay, startOfWeek, streakFrom } from "@/lib/time";

export default function ProgressPage() {
  const { session } = useMe();
  const since = useMemo(() => {
    const d = startOfDay();
    d.setDate(d.getDate() - 89);
    return d;
  }, []);
  const { rows, loading, reload } = useMySessions(session.user.id, since);
  const [confirm, setConfirm] = useState<number | null>(null);

  const stats = useMemo(() => {
    const byDay = new Map<string, number>();
    for (const r of rows) byDay.set(dayKey(r.ended_at), (byDay.get(dayKey(r.ended_at)) ?? 0) + r.minutes);
    const last14 = Array.from({ length: 14 }, (_, i) => {
      const d = startOfDay();
      d.setDate(d.getDate() - (13 - i));
      return { d, min: byDay.get(dayKey(d)) ?? 0 };
    });
    const week = rows.filter((r) => new Date(r.ended_at) >= startOfWeek()).reduce((a, r) => a + r.minutes, 0);
    const subjects = new Map<string, number>();
    for (const r of rows) {
      const k = r.subject?.trim() || "Other";
      subjects.set(k, (subjects.get(k) ?? 0) + r.minutes);
    }
    return {
      last14,
      week,
      total: rows.reduce((a, r) => a + r.minutes, 0),
      streak: streakFrom(rows.map((r) => r.ended_at)),
      best: Math.max(0, ...byDay.values()),
      subjects: [...subjects.entries()].sort((a, b) => b[1] - a[1]).slice(0, 6),
    };
  }, [rows]);

  const max = Math.max(30, ...stats.last14.map((d) => d.min));
  const subjMax = Math.max(1, ...stats.subjects.map((s) => s[1]));

  async function remove(id: number) {
    await supabase.from("study_sessions").delete().eq("id", id);
    setConfirm(null);
    reload();
  }

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-3xl font-bold">Your progress</h1>
      <p className="text-muted">The last 90 days of studying.</p>

      <section className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "This week", value: fmtMinutes(stats.week), tint: "bg-butter", icon: "calendar" as const },
          { label: "Streak", value: `${stats.streak} day${stats.streak === 1 ? "" : "s"}`, tint: "bg-peach", icon: "flame" as const },
          { label: "Best day", value: fmtMinutes(stats.best), tint: "bg-mint", icon: "star" as const },
          { label: "90-day total", value: fmtMinutes(stats.total), tint: "bg-soft", icon: "books" as const },
        ].map((s) => (
          <div key={s.label} className="card flex items-center gap-3 p-4 sm:p-5">
            <div className={`grid size-11 shrink-0 place-items-center rounded-2xl text-accent-ink ${s.tint}`}><Icon name={s.icon} size={22} /></div>
            <div className="min-w-0">
              <p className="text-sm font-bold text-muted">{s.label}</p>
              <p className="truncate font-display text-xl font-bold sm:text-2xl">{loading ? "…" : s.value}</p>
            </div>
          </div>
        ))}
      </section>

      <section className="card mt-6 p-6">
        <h2 className="font-display text-lg font-bold">Last 14 days</h2>
        <div className="mt-6 flex h-48 items-end gap-1.5 sm:gap-3">
          {stats.last14.map(({ d, min }) => {
            const isToday = dayKey(d) === dayKey(new Date());
            return (
              <div key={dayKey(d)} className="group flex h-full flex-1 flex-col items-center justify-end gap-2">
                <span className="text-[10px] font-bold text-muted opacity-0 transition group-hover:opacity-100">{min ? fmtMinutes(min) : ""}</span>
                <div
                  className="w-full rounded-t-lg transition-all"
                  style={{ height: `${Math.max(min ? 6 : 2, (min / max) * 100)}%`, background: min ? "var(--accent)" : "var(--softer)", opacity: isToday ? 1 : 0.75 }}
                  title={`${d.toDateString()}: ${fmtMinutes(min)}`}
                />
                <span className={`text-[10px] font-bold sm:text-xs ${isToday ? "text-accent-ink" : "text-muted"}`}>
                  {d.toLocaleDateString(undefined, { weekday: "narrow" })}
                </span>
              </div>
            );
          })}
        </div>
      </section>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <section className="card p-6">
          <h2 className="font-display text-lg font-bold">By subject</h2>
          {stats.subjects.length === 0 ? (
            <p className="mt-2 text-sm text-muted">Name your sessions in the timer to see them here.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {stats.subjects.map(([name, min]) => (
                <li key={name}>
                  <div className="flex justify-between text-sm font-bold">
                    <span className="truncate">{name}</span>
                    <span className="text-accent-ink">{fmtMinutes(min)}</span>
                  </div>
                  <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-softer">
                    <div className="h-full rounded-full bg-accent" style={{ width: `${(min / subjMax) * 100}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="card p-6">
          <h2 className="font-display text-lg font-bold">Recent sessions</h2>
          {rows.length === 0 ? (
            <p className="mt-2 text-sm text-muted">No sessions yet. Go start the focus timer!</p>
          ) : (
            <ul className="mt-3 divide-y-[1.5px] divide-line">
              {rows.slice(0, 8).map((r) => (
                <li key={r.id} className="flex items-center gap-3 py-2.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{r.subject || "Focus session"}</p>
                    <p className="text-xs text-muted">{new Date(r.ended_at).toLocaleString(undefined, { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}</p>
                  </div>
                  <span className="font-bold text-accent-ink">{fmtMinutes(r.minutes)}</span>
                  {confirm === r.id ? (
                    <button onClick={() => remove(r.id)} className="rounded-full bg-red-500 px-2.5 py-1 text-xs font-bold text-white">Delete?</button>
                  ) : (
                    <button onClick={() => setConfirm(r.id)} className="rounded-full px-2 py-1 text-xs text-muted hover:bg-softer" aria-label="Delete session"><Icon name="close" size={14} /></button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
