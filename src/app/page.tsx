"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { ModeToggle, ThemePicker } from "@/components/ThemePicker";
import { signInWithGoogle, useSession } from "@/lib/auth";

const STRIPS = [
  { text: "Pomodoro • Flashcards • Quizzes • Notes •", cls: "bg-softer text-accent-ink", r: "-4deg", top: "14%" },
  { text: "Who studied the most this week? •", cls: "bg-ink text-bg", r: "3deg", top: "38%" },
  { text: "Study together • Stay on streak •", cls: "bg-mint text-ink", r: "-2deg", top: "62%" },
  { text: "25 min focus • 5 min break •", cls: "bg-peach text-ink", r: "2.5deg", top: "84%" },
];

export default function Landing() {
  const router = useRouter();
  const { session } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [invited, setInvited] = useState(false);

  // Google sends errors back in the URL (e.g. if the sign-in was cancelled).
  useEffect(() => {
    const q = new URLSearchParams(window.location.search + window.location.hash.replace("#", "&"));
    const invite = q.get("invite");
    if (invite) {
      localStorage.setItem("sb-invite", invite.toUpperCase());
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setInvited(true);
    } else if (localStorage.getItem("sb-invite")) setInvited(true);
    const msg = q.get("error_description");
    if (msg) {
       
      setError(msg.replace(/\+/g, " "));
      window.history.replaceState(null, "", "/");
    }
  }, []);

  useEffect(() => {
    if (session) router.replace("/home");
  }, [session, router]);

  async function google() {
    setBusy(true);
    setError("");
    const { error } = await signInWithGoogle();
    if (error) {
      setError(error.message);
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-screen overflow-hidden">
      {/* drifting strips in the background */}
      <div className="pointer-events-none absolute inset-0 hidden select-none lg:block" aria-hidden>
        {STRIPS.map((s, i) => (
          <div key={i} className={`absolute -left-10 -right-10 py-4 ${s.cls}`} style={{ top: s.top, transform: `rotate(${s.r})` }}>
            <div className="marquee flex w-max gap-10 whitespace-nowrap font-display text-lg font-semibold tracking-widest uppercase opacity-80" style={{ animationDuration: `${36 + i * 8}s` }}>
              {Array.from({ length: 8 }).map((_, j) => (
                <span key={j}>{s.text}</span>
              ))}
            </div>
          </div>
        ))}
      </div>

      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="rounded-2xl bg-softer p-1"><Mascot size={38} /></div>
          <span className="font-display text-2xl font-bold">study buddies</span>
        </div>
        <ModeToggle />
      </header>

      <main className="relative z-10 mx-auto max-w-6xl px-4 pb-16 pt-4 sm:px-6">
        <div className="card grid overflow-hidden shadow-[0_20px_60px_-25px_color-mix(in_oklab,var(--accent)_45%,transparent)] lg:grid-cols-2">
          {/* left: hero */}
          <section className="relative overflow-hidden bg-soft p-8 sm:p-12">
            <div className="absolute -right-16 -top-16 size-64 rounded-full border-[28px] border-white/25" />
            <h1 className="font-display text-5xl leading-[1.05] font-bold sm:text-6xl">
              Study hard,<br />together.
            </h1>
            <p className="mt-5 max-w-sm text-lg text-ink/75">
              Your squad&apos;s notes, flashcards, quizzes and focus timer, all in one cozy place.
            </p>

            <div className="relative mt-10 max-w-sm">
              <div className="floaty absolute -top-4 left-2 z-10 rounded-full border-2 border-ink/80 bg-butter px-3 py-1 text-sm font-bold" style={{ ["--r" as string]: "-5deg" }}>
                <span className="inline-flex items-center gap-1"><Icon name="flame" size={16} className="text-[#e0733a]" /> 5 day streak</span>
              </div>
              <div className="card rotate-[-2deg] p-5 shadow-lg">
                <div className="flex items-center justify-between text-xs font-bold tracking-widest text-accent-ink">
                  <span>FOCUS TIME</span>
                  <span className="rounded-full bg-butter px-2 py-0.5 text-ink">2 / 4</span>
                </div>
                <div className="mt-3 flex items-center gap-4">
                  <div className="relative grid size-24 place-items-center">
                    <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
                      <circle cx="50" cy="50" r="42" fill="none" stroke="var(--softer)" strokeWidth="10" />
                      <circle cx="50" cy="50" r="42" fill="none" stroke="var(--accent)" strokeWidth="10" strokeLinecap="round" strokeDasharray="264" strokeDashoffset="90" />
                    </svg>
                    <span className="font-display text-xl font-bold">16:24</span>
                  </div>
                  <div>
                    <p className="font-display text-lg font-semibold">Biology ch. 4</p>
                    <p className="text-sm text-muted">3 friends studying now</p>
                  </div>
                </div>
              </div>
              <div className="floaty card absolute -bottom-6 right-0 flex items-center gap-2 rounded-full px-3 py-2 text-sm font-bold shadow-md" style={{ animationDelay: "1.2s" }}>
                <Icon name="trophy" size={16} className="text-[#d99a00]" /> Ana is #1 this week
              </div>
            </div>

            <div className="mt-14">
              <p className="mb-2 text-sm font-bold text-ink/70">Pick your color</p>
              <ThemePicker />
            </div>
          </section>

          {/* right: sign in */}
          <section className="flex flex-col justify-center p-8 sm:p-12">
            <div className="mx-auto w-full max-w-sm">
              <div className="mb-4"><Mascot size={64} /></div>
              {invited && <p className="mb-3 w-fit rounded-full bg-mint px-3 py-1 text-sm font-bold"><span className="inline-flex items-center gap-1.5"><Icon name="mail" size={16} /> You&apos;ve been invited!</span></p>}
              <h2 className="font-display text-3xl font-bold sm:text-4xl">Join your study squad</h2>
              <p className="mt-2 text-muted">Sign in with your Gmail to save your hours and climb the leaderboard. New here? The same button creates your account.</p>

              <button onClick={google} disabled={busy} className="btn btn-primary mt-8 w-full py-3.5 disabled:opacity-70">
                <span className="grid size-7 place-items-center rounded-full bg-white">
                  <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden><path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"/><path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/><path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/><path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"/></svg>
                </span>
                {busy ? "Opening Google..." : "Continue with Google"}
              </button>
              {error && <p className="mt-4 rounded-2xl bg-peach p-3 text-sm font-semibold">Sign-in didn&apos;t work: {error}</p>}
              <p className="mt-6 text-center text-xs text-muted">We only use your name, email and profile picture.</p>
            </div>
          </section>
        </div>
      </main>
    </div>
  );
}
