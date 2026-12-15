"use client";

import { useRooms } from "@/lib/room";
import { useMemo } from "react";
import Link from "next/link";
import { Avatar, useMe } from "@/components/AppShell";
import { FocusWall } from "@/components/FocusWall";
import { Icon, RankBadge, type IconName } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { QuoteBanner } from "@/components/QuoteBanner";
import { ThemePicker } from "@/components/ThemePicker";
import { KINDS, daysUntil, useEvents, useLeaderboard, useMySessions, whenLabel } from "@/lib/data";
import { useSquadTheme } from "@/lib/squadTheme";
import { useSubjects } from "@/lib/subjects";
import { fmtMinutes, startOfWeek, streakFrom } from "@/lib/time";

const TOOLS: { href: string; icon: IconName; title: string; text: string; bg: string }[] = [
  { href: "/notes", icon: "notes", title: "Shared notes", text: "Reviewers, links and files from your room.", bg: "bg-mint" },
  { href: "/flashcards", icon: "cards", title: "Flashcards", text: "Make decks and flip through them.", bg: "bg-peach" },
  { href: "/quizzes", icon: "quiz", title: "Quizzes", text: "Quiz each other before the exam.", bg: "bg-softer" },
  { href: "/schedule", icon: "calendar", title: "Schedule", text: "Exam dates and study plans.", bg: "bg-butter" },
  { href: "/chat", icon: "chat", title: "Group chat", text: "Talk, share links, cheer each other on.", bg: "bg-mint" },
  { href: "/progress", icon: "chart", title: "Progress", text: "Your hours, streaks and subjects.", bg: "bg-peach" },
];

export default function Home() {
  const { session, name, profile } = useMe();
  const { roomId, isRoomAdmin } = useRooms();
  const week = useMemo(() => startOfWeek(), []);
  const since60 = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - 60);
    return d;
  }, []);
  const mine = useMySessions(session.user.id, since60);
  const board = useLeaderboard(week, roomId);
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);
  const allEvents = useEvents(today, null, roomId);
  const subs = useSubjects();
  const squad = useSquadTheme();
  // home shows your own subjects (plus anything without a subject)
  const events = { ...allEvents, rows: allEvents.rows.filter((e) => !subs.hasMine || !e.subject || subs.isMine(e.subject) || e.owner_id === session.user.id) };

  const weekMin = mine.rows.filter((r) => new Date(r.ended_at) >= week).reduce((a, r) => a + r.minutes, 0);
  const streak = streakFrom(mine.rows.map((r) => r.ended_at));
  const studiedToday = mine.rows.some((r) => new Date(r.ended_at) >= today);
  const myIdx = board.rows.findIndex((r) => r.user_id === session.user.id);
  const rank = weekMin > 0 && myIdx >= 0 ? `#${myIdx + 1}` : "#–";

  const first = name.split(" ")[0];
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="mx-auto max-w-6xl">
      {squad.ready && <QuoteBanner site={squad.site} background={squad.background} quote={squad.quote} editLabel={isRoomAdmin ? "Edit room theme" : "Add a quote"} className="mb-6" />}
      <section className="card relative overflow-hidden bg-soft p-8 sm:p-10">
        <div className="absolute -right-10 -top-10 size-48 rounded-full border-[24px] border-white/25" />
        <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="font-semibold text-accent-ink">{hello}</p>
            <h1 className="font-display text-4xl font-bold sm:text-5xl">Hi {first}!</h1>
            <p className="mt-2 max-w-md text-ink/75">
              {weekMin > 0
                ? `You've studied ${fmtMinutes(weekMin)} this week. Keep it going!`
                : "Ready for a focus session? Your first one this week is waiting."}
            </p>
            <div className="mt-5 max-w-md">
              <div className="flex justify-between text-sm font-bold">
                <span>Weekly goal</span>
                <span className="text-accent-ink">
                  {fmtMinutes(weekMin)} / {fmtMinutes(profile.weekly_goal)}{weekMin >= profile.weekly_goal && " · reached!"}
                </span>
              </div>
              <div className="mt-1.5 h-3 overflow-hidden rounded-full bg-white/60">
                <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.min(100, (weekMin / profile.weekly_goal) * 100)}%` }} />
              </div>
            </div>
            <div className="mt-6 flex flex-wrap gap-3">
              <Link href="/timer" className="btn btn-primary"><Icon name="play" size={18} /> Start focusing</Link>
              <Link href="/room" className="btn btn-ghost"><Icon name="room" size={18} /> Join the call</Link>
            </div>
          </div>
          <div className="floaty self-center"><Mascot size={120} /></div>
        </div>
      </section>

      <section className="mt-6 grid gap-4 sm:grid-cols-3">
        {[
          { label: "This week", value: fmtMinutes(weekMin), tint: "bg-butter", icon: "timer" as const, href: "/progress" },
          { label: "Streak", value: `${streak} day${streak === 1 ? "" : "s"}`, tint: "bg-mint", icon: "flame" as const, href: "/progress" },
          { label: "Rank this week", value: rank, tint: "bg-peach", icon: "trophy" as const, href: "/leaderboard" },
        ].map((s) => (
          <Link key={s.label} href={s.href} className="card flex items-center gap-4 p-5 transition hover:-translate-y-0.5 hover:border-accent">
            <div className={`grid size-12 place-items-center rounded-2xl text-xl ${s.tint}`}><Icon name={s.icon} size={24} /></div>
            <div>
              <p className="text-sm font-bold text-muted">{s.label}</p>
              <p className="font-display text-2xl font-bold">{mine.loading ? "…" : s.value}</p>
            </div>
          </Link>
        ))}
      </section>

      {!mine.loading && streak > 0 && !studiedToday && (
        <Link href="/timer" className="card mt-6 flex items-center gap-4 border-[#f3b48c] bg-peach p-4 transition hover:-translate-y-0.5">
          <div className="grid size-11 shrink-0 place-items-center rounded-2xl bg-white/60 text-[#e0703a]"><Icon name="flame" size={24} /></div>
          <div className="min-w-0 flex-1">
            <p className="font-bold">Your {streak}-day streak ends tonight</p>
            <p className="text-sm text-ink/70">One focus session today keeps it going.</p>
          </div>
          <span className="btn btn-primary hidden shrink-0 sm:inline-flex"><Icon name="play" size={16} /> Start</span>
        </Link>
      )}

      <div className="mt-6"><FocusWall /></div>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <section className="card p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold">Make it yours</h2>
              <p className="text-sm text-muted">Pick a theme color, or tap the rainbow to choose any color.</p>
            </div>
            <ThemePicker />
          </div>
        </section>

        <section className="card p-6 lg:row-span-2">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Top this week</h2>
            <Link href="/leaderboard" className="text-sm font-bold text-accent-ink"><span className="inline-flex items-center gap-1">See all <Icon name="arrowRight" size={14} /></span></Link>
          </div>
          <ol className="mt-4 space-y-3">
            {board.rows.slice(0, 5).map((r, i) => (
              <li key={r.user_id} className="flex items-center gap-3">
                <span className="grid w-7 place-items-center">{r.minutes > 0 ? <RankBadge rank={i + 1} size={26} /> : <span className="font-bold text-muted">{i + 1}</span>}</span>
                <Avatar name={r.display_name || "?"} url={r.avatar_url} emoji={r.avatar_emoji} accent={r.accent} size={34} />
                <span className="min-w-0 flex-1 truncate font-semibold">{r.display_name || "Friend"}</span>
                <span className="font-bold text-accent-ink">{fmtMinutes(r.minutes)}</span>
              </li>
            ))}
            {board.rows.length <= 1 && (
              <li className="rounded-2xl bg-softer p-3 text-sm text-muted">Send the link to your friends so they can join!</li>
            )}
          </ol>
        </section>

        <section className="card p-6">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-xl font-bold">Coming up</h2>
            <Link href="/schedule" className="text-sm font-bold text-accent-ink"><span className="inline-flex items-center gap-1">Schedule <Icon name="arrowRight" size={14} /></span></Link>
          </div>
          <ul className="mt-3 space-y-2">
            {events.rows.slice(0, 4).map((e) => {
              const d = daysUntil(e.starts_at);
              return (
                <li key={e.id} className="flex items-center gap-3">
                  <span className="size-2.5 shrink-0 rounded-full" style={{ background: e.color || subs.colorOf(e.subject) || KINDS[e.kind].dot }} />
                  <span className="min-w-0 flex-1 truncate font-semibold">{e.title}</span>
                  <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-xs font-bold ${e.kind === "exam" ? "bg-peach" : "bg-softer"}`}>
                    {e.kind === "exam" && d > 1 ? `${d} days` : whenLabel(e.starts_at)}
                  </span>
                </li>
              );
            })}
            {!events.loading && events.rows.length === 0 && (
              <li className="rounded-2xl bg-softer p-3 text-sm text-muted">No exams or plans yet. Add your exam dates so everyone can see the countdown.</li>
            )}
          </ul>
        </section>

        <section className="lg:col-span-2">
          <h2 className="font-display text-2xl font-bold">Study tools</h2>
          <div className="mt-4 grid grid-cols-2 gap-4 xl:grid-cols-3">
            {TOOLS.map((f) => (
              <Link key={f.title} href={f.href} className="card p-5 transition hover:-translate-y-0.5 hover:shadow-md">
                <div className={`grid size-12 place-items-center rounded-2xl text-accent-ink ${f.bg}`}><Icon name={f.icon} size={24} /></div>
                <h3 className="mt-4 font-display text-lg font-bold">{f.title}</h3>
                <p className="mt-1 text-sm text-muted">{f.text}</p>
              </Link>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
