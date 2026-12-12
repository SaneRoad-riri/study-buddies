"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Mascot } from "@/components/Mascot";
import { ModeToggle, ThemePicker } from "@/components/ThemePicker";
import { useSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const NAV = [
  { icon: "🏠", label: "Home" },
  { icon: "⏱️", label: "Focus timer" },
  { icon: "🏆", label: "Leaderboard" },
  { icon: "📝", label: "Notes" },
  { icon: "🃏", label: "Flashcards" },
  { icon: "❓", label: "Quizzes" },
  { icon: "📅", label: "Schedule" },
  { icon: "💬", label: "Group chat" },
];

const FEATURES = [
  { icon: "⏱️", title: "Focus timer", text: "Pomodoro sessions that count toward your hours.", bg: "bg-soft" },
  { icon: "🏆", title: "Leaderboard", text: "See who studied the most this week.", bg: "bg-butter" },
  { icon: "📝", title: "Shared notes", text: "Upload and share notes with the squad.", bg: "bg-mint" },
  { icon: "🃏", title: "Flashcards", text: "Make decks and flip through them together.", bg: "bg-peach" },
  { icon: "❓", title: "Quizzes", text: "Quiz each other before the exam.", bg: "bg-softer" },
  { icon: "📅", title: "Schedule", text: "Plan study sessions and exam dates.", bg: "bg-mint" },
  { icon: "💬", title: "Group chat", text: "Talk, share links, cheer each other on.", bg: "bg-peach" },
  { icon: "📈", title: "Progress", text: "Your streaks and hours over time.", bg: "bg-butter" },
];

type Profile = { display_name: string | null; avatar_url: string | null };

export default function Home() {
  const router = useRouter();
  const { session, loading } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);

  useEffect(() => {
    if (!loading && !session) router.replace("/");
  }, [loading, session, router]);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("profiles")
      .select("display_name, avatar_url")
      .eq("id", session.user.id)
      .single()
      .then(({ data }) => setProfile(data));
  }, [session]);

  if (loading || !session) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="floaty"><Mascot size={72} mood="sleepy" /></div>
      </div>
    );
  }

  const name = profile?.display_name?.split(" ")[0] || session.user.email?.split("@")[0] || "friend";
  const hour = new Date().getHours();
  const hello = hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";

  return (
    <div className="flex min-h-screen">
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r-[1.5px] border-line bg-surface p-5 md:flex">
        <div className="mb-8 flex items-center gap-2.5">
          <div className="rounded-2xl bg-softer p-1"><Mascot size={34} /></div>
          <span className="font-display text-xl font-bold">study buddies</span>
        </div>
        <nav className="flex flex-col gap-1">
          {NAV.map((n, i) => (
            <button
              key={n.label}
              className={`flex items-center gap-3 rounded-2xl px-4 py-2.5 text-left font-semibold transition ${
                i === 0 ? "bg-soft text-accent-ink" : "text-muted hover:bg-softer hover:text-ink"
              }`}
            >
              <span>{n.icon}</span>
              {n.label}
            </button>
          ))}
        </nav>
        <button
          onClick={() => supabase.auth.signOut()}
          className="mt-auto rounded-2xl px-4 py-2.5 text-left font-semibold text-muted hover:bg-softer"
        >
          👋 Sign out
        </button>
      </aside>

      <main className="flex-1 px-5 py-6 sm:px-10">
        <header className="flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 md:hidden">
            <Mascot size={36} />
            <span className="font-display text-lg font-bold">study buddies</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <ModeToggle />
            {profile?.avatar_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={profile.avatar_url} alt="" className="size-10 rounded-full border-2 border-accent" referrerPolicy="no-referrer" />
            ) : (
              <div className="grid size-10 place-items-center rounded-full bg-soft font-display font-bold text-accent-ink">
                {name[0]?.toUpperCase()}
              </div>
            )}
          </div>
        </header>

        <section className="card relative mt-6 overflow-hidden bg-soft p-8 sm:p-10">
          <div className="absolute -right-10 -top-10 size-48 rounded-full border-[24px] border-white/25" />
          <div className="relative flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-accent-ink">{hello} ✨</p>
              <h1 className="font-display text-4xl font-bold sm:text-5xl">Hi {name}!</h1>
              <p className="mt-2 max-w-md text-ink/75">Ready for a focus session? Your hours this week will show up here once the timer is ready.</p>
              <button className="btn btn-primary mt-6">▶ Start focusing</button>
            </div>
            <div className="floaty self-center"><Mascot size={120} /></div>
          </div>
        </section>

        <section className="mt-6 grid gap-4 sm:grid-cols-3">
          {[
            { label: "This week", value: "0h 0m", tint: "bg-butter" },
            { label: "Streak", value: "0 days 🔥", tint: "bg-mint" },
            { label: "Rank", value: "#–", tint: "bg-peach" },
          ].map((s) => (
            <div key={s.label} className="card flex items-center gap-4 p-5">
              <div className={`size-12 rounded-2xl ${s.tint}`} />
              <div>
                <p className="text-sm font-bold text-muted">{s.label}</p>
                <p className="font-display text-2xl font-bold">{s.value}</p>
              </div>
            </div>
          ))}
        </section>

        <section className="card mt-6 p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="font-display text-xl font-bold">Make it yours 🎨</h2>
              <p className="text-sm text-muted">Pick a theme color, or tap the rainbow to choose any color.</p>
            </div>
            <ThemePicker />
          </div>
        </section>

        <h2 className="mt-10 font-display text-2xl font-bold">Coming soon</h2>
        <section className="mt-4 grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {FEATURES.map((f) => (
            <div key={f.title} className="card group p-5 transition hover:-translate-y-1 hover:border-accent">
              <div className={`grid size-12 place-items-center rounded-2xl text-2xl ${f.bg}`}>{f.icon}</div>
              <h3 className="mt-4 font-display text-lg font-bold">{f.title}</h3>
              <p className="mt-1 text-sm text-muted">{f.text}</p>
            </div>
          ))}
        </section>
      </main>
    </div>
  );
}
