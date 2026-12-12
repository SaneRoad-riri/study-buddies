"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Mascot } from "@/components/Mascot";
import { logSession, useMySessions } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { fmtMinutes, startOfDay } from "@/lib/time";

type Phase = "focus" | "short" | "long";
const TIMER_KEY = "sb-timer";
const LABEL: Record<Phase, string> = { focus: "Focus", short: "Short break", long: "Long break" };
const FOCUS_CHOICES = [15, 25, 45, 60];
const BREAK: Record<Exclude<Phase, "focus">, number> = { short: 5, long: 15 };

type Buddy = { key: string; name: string; avatar: string | null; accent: string | null; subject: string; phase: Phase | "idle" };

function chime() {
  try {
    const ctx = new AudioContext();
    [660, 880, 990].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.frequency.value = f;
      o.type = "sine";
      g.gain.setValueAtTime(0.0001, ctx.currentTime + i * 0.18);
      g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + i * 0.18 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + i * 0.18 + 0.5);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.18);
      o.stop(ctx.currentTime + i * 0.18 + 0.55);
    });
  } catch {}
}

export default function TimerPage() {
  const { session, profile, name } = useMe();
  const todayStart = useMemo(() => startOfDay(), []);
  const today = useMySessions(session.user.id, todayStart);
  const reloadToday = today.reload;

  const [focusLen, setFocusLen] = useState(25);
  const [phase, setPhase] = useState<Phase>("focus");
  const [subject, setSubject] = useState("");
  const [running, setRunning] = useState(false);
  const [left, setLeft] = useState(25 * 60); // seconds
  const [round, setRound] = useState(0); // finished focus rounds this sitting
  const [toast, setToast] = useState("");
  const endAt = useRef<number | null>(null);
  const focusStarted = useRef<Date | null>(null);
  const [buddies, setBuddies] = useState<Buddy[]>([]);
  const channel = useRef<ReturnType<typeof supabase.channel> | null>(null);

  const total = (phase === "focus" ? focusLen : BREAK[phase]) * 60;

  // Keep the timer going when you visit other pages or refresh.
  const restored = useRef(false);
  useEffect(() => {
    try {
      const t = JSON.parse(localStorage.getItem(TIMER_KEY) || "null");
      if (t) {
        /* eslint-disable react-hooks/set-state-in-effect */
        setFocusLen(t.focusLen);
        setPhase(t.phase);
        setSubject(t.subject);
        setRound(t.round);
        focusStarted.current = t.focusStarted ? new Date(t.focusStarted) : null;
        if (t.running && t.endAt) {
          endAt.current = t.endAt;
          setLeft(Math.max(0, Math.round((t.endAt - Date.now()) / 1000)));
          setRunning(true);
        } else setLeft(t.left);
        /* eslint-enable react-hooks/set-state-in-effect */
      }
    } catch {}
    restored.current = true;
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    localStorage.setItem(
      TIMER_KEY,
      JSON.stringify({ focusLen, phase, subject, round, left, running, endAt: endAt.current, focusStarted: focusStarted.current?.toISOString() ?? null }),
    );
  }, [focusLen, phase, subject, round, left, running]);

  // Warn before closing the tab in the middle of a focus round.
  useEffect(() => {
    if (!running || phase !== "focus") return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running, phase]);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(""), 3500);
  };

  const save = useCallback(
    async (minutes: number) => {
      if (!focusStarted.current || minutes < 1) return;
      const { error } = await logSession(subject, minutes, focusStarted.current);
      focusStarted.current = null;
      if (error) flash("Couldn't save that session 😢 " + error.message);
      else {
        flash(`+${fmtMinutes(minutes)} saved! 🎉`);
        reloadToday();
      }
    },
    [subject, reloadToday],
  );

  const switchTo = useCallback(
    (p: Phase) => {
      setPhase(p);
      setRunning(false);
      endAt.current = null;
      setLeft((p === "focus" ? focusLen : BREAK[p]) * 60);
    },
    [focusLen],
  );

  // tick
  useEffect(() => {
    if (!running) return;
    const id = setInterval(() => {
      if (endAt.current === null) return;
      const s = Math.max(0, Math.round((endAt.current - Date.now()) / 1000));
      setLeft(s);
      if (s === 0) {
        endAt.current = null; // make sure a finished round is only saved once
        chime();
        if (phase === "focus") {
          save(focusLen);
          const next = round + 1;
          setRound(next);
          switchTo(next % 4 === 0 ? "long" : "short");
        } else switchTo("focus");
      }
    }, 250);
    return () => clearInterval(id);
  }, [running, phase, focusLen, round, save, switchTo]);

  // tab title
  useEffect(() => {
    const mm = String(Math.floor(left / 60)).padStart(2, "0");
    const ss = String(left % 60).padStart(2, "0");
    document.title = running ? `${mm}:${ss} · ${LABEL[phase]}` : "Study Buddies";
    return () => {
      document.title = "Study Buddies";
    };
  }, [left, running, phase]);

  // who's studying right now
  useEffect(() => {
    const ch = supabase.channel("focus-room", { config: { presence: { key: session.user.id } } });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<Omit<Buddy, "key">>();
      setBuddies(Object.entries(state).map(([key, metas]) => ({ key, ...metas[0] })));
    }).subscribe();
    channel.current = ch;
    return () => {
      supabase.removeChannel(ch);
    };
  }, [session.user.id]);

  useEffect(() => {
    channel.current?.track({
      name,
      avatar: profile?.avatar_url ?? null,
      accent: profile?.accent ?? null,
      subject,
      phase: running ? phase : "idle",
    });
  }, [name, profile, subject, running, phase, buddies.length]);

  function start() {
    if (phase === "focus" && !focusStarted.current) focusStarted.current = new Date();
    endAt.current = Date.now() + left * 1000;
    setRunning(true);
  }
  function pause() {
    setRunning(false);
  }
  function stopAndSave() {
    if (phase === "focus") {
      const studied = Math.floor((total - left) / 60);
      if (studied >= 1) save(studied);
      else flash("Study at least 1 minute to save it 🙂");
    }
    switchTo("focus");
  }

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const pct = 1 - left / total;
  const R = 120;
  const C = 2 * Math.PI * R;
  const todayMin = today.rows.reduce((a, r) => a + r.minutes, 0);
  const others = buddies.filter((b) => b.key !== session.user.id && b.phase !== "idle");

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-3xl font-bold">Focus timer ⏱️</h1>
      <p className="text-muted">Every finished focus session is added to your hours and the leaderboard.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <section className={`card relative overflow-hidden p-6 sm:p-10 ${phase === "focus" ? "bg-surface" : "bg-mint"}`}>
          <div className="flex flex-wrap justify-center gap-2">
            {(Object.keys(LABEL) as Phase[]).map((p) => (
              <button
                key={p}
                onClick={() => !running && switchTo(p)}
                disabled={running}
                className={`rounded-full px-4 py-2 text-sm font-bold transition ${phase === p ? "bg-accent text-white" : "bg-softer text-accent-ink hover:bg-soft"} disabled:cursor-not-allowed`}
              >
                {LABEL[p]}
              </button>
            ))}
          </div>

          <div className="relative mx-auto mt-8 grid size-[280px] place-items-center">
            <svg viewBox="0 0 280 280" className="absolute inset-0 -rotate-90">
              <circle cx="140" cy="140" r={R} fill="none" stroke="var(--softer)" strokeWidth="18" />
              <circle cx="140" cy="140" r={R} fill="none" stroke="var(--accent)" strokeWidth="18" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: "stroke-dashoffset .3s linear" }} />
            </svg>
            <div className="text-center">
              <div className={running ? "floaty" : ""}><Mascot size={56} mood={phase === "focus" ? (running ? "happy" : "wow") : "sleepy"} /></div>
              <p className="font-display text-6xl font-bold tabular-nums">{mm}:{ss}</p>
              <p className="text-sm font-bold text-muted">{LABEL[phase]} · round {(round % 4) + 1} of 4</p>
            </div>
          </div>

          {phase === "focus" && (
            <div className="mx-auto mt-6 max-w-sm space-y-3">
              <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={80} placeholder="What are you studying? (e.g. Biology ch. 4)" className="input text-center" />
              {!running && left === total && (
                <div className="flex justify-center gap-2">
                  {FOCUS_CHOICES.map((m) => (
                    <button
                      key={m}
                      onClick={() => {
                        setFocusLen(m);
                        setLeft(m * 60);
                      }}
                      className={`whitespace-nowrap rounded-full border-[1.5px] px-3 py-1 text-sm font-bold ${focusLen === m ? "border-accent bg-softer text-accent-ink" : "border-line text-muted"}`}
                    >
                      {m} min
                    </button>
                  ))}
                </div>
              )}
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {running ? (
              <button onClick={pause} className="btn btn-primary min-w-36">⏸ Pause</button>
            ) : (
              <button onClick={start} className="btn btn-primary min-w-36">▶ {left < total ? "Resume" : "Start"}</button>
            )}
            {(running || left < total) && (
              <button onClick={stopAndSave} className="btn btn-ghost">{phase === "focus" ? "⏹ Stop & save" : "Skip break"}</button>
            )}
          </div>

          {toast && <div className="absolute inset-x-0 top-4 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm font-bold text-bg shadow-lg">{toast}</div>}
        </section>

        <aside className="space-y-6">
          <div className="card p-5">
            <p className="text-sm font-bold text-muted">Today</p>
            <p className="font-display text-3xl font-bold">{fmtMinutes(todayMin)}</p>
            <p className="text-sm text-muted">{today.rows.length} session{today.rows.length === 1 ? "" : "s"}</p>
            <ul className="mt-3 space-y-1.5 text-sm">
              {today.rows.slice(0, 5).map((r) => (
                <li key={r.id} className="flex justify-between gap-2">
                  <span className="truncate">{r.subject || "Focus session"}</span>
                  <span className="font-bold text-accent-ink">{fmtMinutes(r.minutes)}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="card p-5">
            <p className="font-display text-lg font-bold">Studying now 👀</p>
            {others.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nobody else yet. Start a session and your friends will see you here!</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {others.map((b) => (
                  <li key={b.key} className="flex items-center gap-3">
                    <Avatar name={b.name} url={b.avatar} accent={b.accent} size={34} />
                    <div className="min-w-0">
                      <p className="truncate font-bold">{b.name}</p>
                      <p className="truncate text-xs text-muted">{b.phase === "focus" ? `📖 ${b.subject || "Focusing"}` : "☕ On a break"}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
