"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { Celebrate } from "@/components/Celebrate";
import { supabase } from "@/lib/supabase";
import { logSession, useMySessions } from "@/lib/data";
import { SoundPanel } from "@/components/SoundPanel";
import { playAlarm } from "@/lib/sound";
import { TIMER_EVENT, TIMER_KEY } from "@/lib/presence";
import { fmtMinutes, startOfDay, startOfWeek } from "@/lib/time";
import { LofiScene, SCENES, ScenePreview, useFocusBg, type FocusBg, type SceneId } from "@/components/LofiScenes";
import { BackdropMedia, fileUrl, isVideo, useSquadTheme } from "@/lib/squadTheme";

type Phase = "focus" | "short" | "long";
const LABEL: Record<Phase, string> = { focus: "Focus", short: "Short break", long: "Long break" };
const FOCUS_CHOICES = [15, 25, 45, 60];
const BREAK: Record<Exclude<Phase, "focus">, number> = { short: 5, long: 15 };
const AUTO_KEY = "sb-focusmode"; // "1" = open focus mode by itself when a round starts

export default function TimerPage() {
  const { session, buddies, profile } = useMe();
  const weeklyGoal = profile.weekly_goal;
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
  const [zen, setZen] = useState(false); // full-screen focus mode
  const [autoZen, setAutoZen] = useState(false);
  const [party, setParty] = useState<{ title: string; sub: string; goal: boolean } | null>(null);
  const endParty = useCallback(() => setParty(null), []);
  const endAt = useRef<number | null>(null);
  const focusStarted = useRef<Date | null>(null);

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
     
    setAutoZen(localStorage.getItem(AUTO_KEY) === "1");
  }, []);

  useEffect(() => {
    if (!restored.current) return;
    localStorage.setItem(
      TIMER_KEY,
      JSON.stringify({ focusLen, phase, subject, round, left, running, endAt: endAt.current, focusStarted: focusStarted.current?.toISOString() ?? null }),
    );
    window.dispatchEvent(new Event(TIMER_EVENT));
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
    async (minutes: number, full = false) => {
      if (!focusStarted.current || minutes < 1) return;
      const { error } = await logSession(subject, minutes, focusStarted.current);
      focusStarted.current = null;
      if (error) return flash("Couldn't save that session: " + error.message);
      reloadToday();
      // did this session push you past your weekly goal?
      const { data } = await supabase.from("study_sessions").select("minutes").eq("user_id", session.user.id).gte("ended_at", startOfWeek().toISOString());
      const week = (data ?? []).reduce((a, r) => a + r.minutes, 0);
      if (weeklyGoal > 0 && week >= weeklyGoal && week - minutes < weeklyGoal)
        setParty({ title: "Weekly goal reached!", sub: `${fmtMinutes(week)} this week. Mochi is so proud of you.`, goal: true });
      else if (full) setParty({ title: "Session done!", sub: `+${fmtMinutes(minutes)} added to your hours. Time for a break.`, goal: false });
      else flash(`+${fmtMinutes(minutes)} added to your hours`);
    },
    [subject, reloadToday, session.user.id, weeklyGoal],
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
        playAlarm();
        if (phase === "focus") {
          save(focusLen, true);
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

  function start() {
    if (phase === "focus" && !focusStarted.current) focusStarted.current = new Date();
    endAt.current = Date.now() + left * 1000;
    setRunning(true);
    if (autoZen && phase === "focus") openZen();
  }
  function openZen() {
    setZen(true);
    // Real full screen hides the browser bars and other tabs too. Not every phone allows it, which is fine.
    document.documentElement.requestFullscreen?.().catch(() => {});
  }
  function closeZen() {
    setZen(false);
    if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  }
  function toggleAutoZen(on: boolean) {
    setAutoZen(on);
    localStorage.setItem(AUTO_KEY, on ? "1" : "0");
  }
  function pause() {
    setRunning(false);
  }
  function stopAndSave() {
    if (phase === "focus") {
      const studied = Math.floor((total - left) / 60);
      if (studied >= 1) save(studied);
      else flash("Study at least 1 minute to save it");
    }
    switchTo("focus");
  }

  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const pct = 1 - left / total;
  const R = 120;
  const C = 2 * Math.PI * R;
  const todayMin = today.rows.reduce((a, r) => a + r.minutes, 0);
  const others = buddies.filter((b) => b.key !== session.user.id && (b.status === "studying" || b.status === "break"));

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-3xl font-bold">Focus timer</h1>
      <p className="text-muted">Every finished focus session is added to your hours and the leaderboard.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <section className={`card relative overflow-hidden p-6 sm:p-10 ${phase === "focus" ? "bg-surface" : "bg-mint"}`}>
          <div className="flex flex-wrap justify-center gap-2">
            {(Object.keys(LABEL) as Phase[]).map((p) => (
              <button
                key={p}
                onClick={() => !running && switchTo(p)}
                disabled={running}
                className={`rounded-full px-4 py-2 text-sm font-bold transition ${phase === p ? "bg-accent text-on-accent" : "bg-softer text-accent-ink hover:bg-soft"} disabled:cursor-not-allowed`}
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
              <div className={`mx-auto w-fit ${running ? "floaty" : ""}`}><Mascot size={56} mood={phase === "focus" ? (running ? "happy" : "wow") : "sleepy"} /></div>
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
              <button onClick={pause} className="btn btn-primary min-w-36"><Icon name="pause" size={18} /> Pause</button>
            ) : (
              <button onClick={start} className="btn btn-primary min-w-36"><Icon name="play" size={18} /> {left < total ? "Resume" : "Start"}</button>
            )}
            {(running || left < total) && (
              <button onClick={stopAndSave} className="btn btn-ghost">{phase === "focus" ? <><Icon name="stop" size={16} /> Stop &amp; save</> : <><Icon name="skip" size={16} /> Skip break</>}</button>
            )}
            <button onClick={openZen} className="btn btn-ghost"><Icon name="expand" size={16} /> Focus mode</button>
          </div>
          <label className="mx-auto mt-4 flex w-fit cursor-pointer items-center gap-2 text-sm font-semibold text-muted">
            <input type="checkbox" checked={autoZen} onChange={(e) => toggleAutoZen(e.target.checked)} className="size-4 accent-[var(--accent)]" />
            Open focus mode when I start
          </label>

          {toast && <div className="absolute inset-x-0 top-4 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm font-bold text-bg shadow-lg">{toast}</div>}
        </section>

        {party && <Celebrate title={party.title} sub={party.sub} sticker={party.goal ? "goodluck" : "done"} onDone={endParty} />}

        {zen && (
          <FocusMode
            time={`${mm}:${ss}`}
            pct={pct}
            phase={phase}
            round={(round % 4) + 1}
            subject={subject}
            running={running}
            started={left < total}
            toast={toast}
            onStart={start}
            onPause={pause}
            onStop={stopAndSave}
            onClose={closeZen}
          />
        )}

        <aside className="space-y-6">
          <SoundPanel />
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
            <p className="font-display text-lg font-bold"><span className="inline-flex items-center gap-2">Studying now <Icon name="live" size={18} className="text-accent" /></span></p>
            {others.length === 0 ? (
              <p className="mt-2 text-sm text-muted">Nobody else yet. Start a session and your friends will see you here!</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {others.map((b) => (
                  <li key={b.key} className="flex items-center gap-3">
                    <Avatar name={b.name} url={b.avatar} emoji={b.emoji} accent={b.accent} size={34} />
                    <div className="min-w-0">
                      <p className="truncate font-bold">{b.name}</p>
                      <p className="flex items-center gap-1 truncate text-xs text-muted"><Icon name={b.status === "studying" ? "book" : "coffee"} size={13} />{b.status === "studying" ? b.subject || "Focusing" : "On a break"}</p>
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

/** Full-screen, distraction-free view of the timer: just the clock, what you're studying and the controls. */
function FocusMode(p: {
  time: string;
  pct: number;
  phase: Phase;
  round: number;
  subject: string;
  running: boolean;
  started: boolean;
  toast: string;
  onStart: () => void;
  onPause: () => void;
  onStop: () => void;
  onClose: () => void;
}) {
  const { onClose, running, onStart, onPause } = p;
  const [calm, setCalm] = useState(false); // hide the controls after a few still seconds
  const [bg, setBg] = useFocusBg();
  const [picking, setPicking] = useState(false);
  const { media } = useSquadTheme();
  const roomBgs = media.filter((m) => m.kind === "background");
  const roomBg = bg.startsWith("media:") ? roomBgs.find((m) => `media:${m.id}` === bg) ?? null : null;
  // an uploaded background that was deleted falls back to the first drawn scene
  const shown: FocusBg = bg.startsWith("media:") && !roomBg ? "rain" : bg;
  const scene = SCENES.some((s) => s.id === shown) ? (shown as SceneId) : null;
  const lofi = !!scene || !!roomBg;

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (picking) setPicking(false);
        else onClose();
      }
      if (e.key === " " && !(e.target instanceof HTMLInputElement)) {
        e.preventDefault();
        if (running) onPause();
        else onStart();
      }
    };
    window.addEventListener("keydown", key);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", key);
      document.body.style.overflow = prev;
    };
  }, [onClose, running, onStart, onPause, picking]);

  useEffect(() => {
    if (!running) return;
    let t = setTimeout(() => setCalm(true), 4000);
    const wake = () => {
      setCalm(false);
      clearTimeout(t);
      t = setTimeout(() => setCalm(true), 4000);
    };
    window.addEventListener("pointermove", wake);
    window.addEventListener("pointerdown", wake);
    window.addEventListener("keydown", wake);
    return () => {
      clearTimeout(t);
      window.removeEventListener("pointermove", wake);
      window.removeEventListener("pointerdown", wake);
      window.removeEventListener("keydown", wake);
    };
  }, [running]);
  const hidden = calm && running && !picking;

  return (
    <div
      role="dialog"
      aria-label="Focus mode"
      className={`fixed inset-0 z-[70] flex flex-col items-center justify-center overflow-hidden px-6 text-center ${hidden ? "cursor-none" : ""} ${lofi ? "lofi-on" : ""}`}
      style={lofi ? { background: "#1d1a33" } : { background: p.phase === "focus" ? "radial-gradient(circle at 50% 35%, var(--softer), var(--bg) 70%)" : "radial-gradient(circle at 50% 35%, var(--mint), var(--bg) 75%)" }}
    >
      {lofi && (
        <div className="pointer-events-none absolute inset-0 -z-0" aria-hidden={!scene}>
          {scene ? <LofiScene id={scene} /> : roomBg && <BackdropMedia media={roomBg} />}
          {/* a soft shade in the middle so the clock stays easy to read on any scene */}
          <div className="absolute inset-0" style={{ background: "radial-gradient(ellipse at 50% 50%, rgba(20,16,40,.55), rgba(20,16,40,.15) 70%)" }} />
        </div>
      )}
      <button
        onClick={() => setPicking((v) => !v)}
        aria-expanded={picking}
        aria-label="Background"
        className={`btn btn-ghost absolute left-4 top-4 z-10 transition-opacity duration-500 sm:left-6 sm:top-6 ${hidden ? "pointer-events-none opacity-0" : ""}`}
      >
        <Icon name="image" size={16} /> <span className="hidden sm:inline">Background</span>
      </button>
      {picking && (
        <div className="card absolute inset-x-4 top-20 z-20 mx-auto max-w-2xl p-4 text-left text-[var(--text)] shadow-xl sm:top-24" role="dialog" aria-label="Choose a background">
          <div className="flex items-center justify-between gap-2">
            <p className="font-display text-lg font-bold">Focus background</p>
            <button onClick={() => setPicking(false)} className="grid size-9 place-items-center rounded-full hover:bg-softer" aria-label="Close"><Icon name="close" size={18} /></button>
          </div>
          <div className="mt-3 grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto sm:grid-cols-3">
            <BgTile label="Plain" on={shown === "plain"} onClick={() => setBg("plain")}>
              <div className="size-full" style={{ background: "radial-gradient(circle at 50% 35%, var(--softer), var(--bg) 70%)" }} />
            </BgTile>
            {SCENES.map((s) => (
              <BgTile key={s.id} label={s.label} on={shown === s.id} onClick={() => setBg(s.id)}>
                <ScenePreview id={s.id} />
              </BgTile>
            ))}
            {roomBgs.map((m) => (
              <BgTile key={m.id} label={m.title || "Room background"} on={shown === `media:${m.id}`} onClick={() => setBg(`media:${m.id}`)}>
                {isVideo(m) ? (
                  <video src={fileUrl(m.path)} muted playsInline preload="metadata" className="size-full object-cover" />
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={fileUrl(m.path)} alt="" className="size-full object-cover" />
                )}
              </BgTile>
            ))}
          </div>
          <p className="mt-3 text-xs text-muted">Saved on this device. {roomBgs.length ? "Pictures your room admin added in Room theme show up here too." : "Your room admin can add more pictures, GIFs or videos in Room theme."}</p>
        </div>
      )}
      <button
        onClick={onClose}
        className={`btn btn-ghost absolute right-4 top-4 z-10 transition-opacity duration-500 sm:right-6 sm:top-6 ${hidden ? "pointer-events-none opacity-0" : ""}`}
      >
        <Icon name="shrink" size={16} /> Exit focus mode
      </button>

      <div className={`relative ${running ? "floaty" : ""}`}>
        <Mascot size={72} mood={p.phase === "focus" ? (running ? "happy" : "wow") : "sleepy"} />
      </div>
      <p className="relative mt-4 text-sm font-bold uppercase tracking-[0.2em] text-accent-ink">
        {LABEL[p.phase]} · round {p.round} of 4
      </p>
      <p className="relative font-display text-[clamp(5rem,22vw,14rem)] font-bold leading-none tabular-nums">{p.time}</p>
      {p.phase === "focus" && p.subject && <p className="relative mt-2 max-w-xl truncate text-xl font-semibold text-muted">{p.subject}</p>}
      {p.phase !== "focus" && <p className="relative mt-2 text-xl font-semibold text-muted">Stretch, drink some water, rest your eyes.</p>}

      <div className="relative mt-8 h-2 w-full max-w-md overflow-hidden rounded-full bg-soft">
        <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(p.pct * 100)}%` }} />
      </div>

      <div className={`relative mt-10 flex flex-wrap justify-center gap-3 transition-opacity duration-500 ${hidden ? "pointer-events-none opacity-0" : ""}`}>
        {running ? (
          <button onClick={onPause} className="btn btn-primary min-w-36"><Icon name="pause" size={18} /> Pause</button>
        ) : (
          <button onClick={onStart} className="btn btn-primary min-w-36"><Icon name="play" size={18} /> {p.started ? "Resume" : "Start"}</button>
        )}
        {p.started && (
          <button onClick={p.onStop} className="btn btn-ghost">{p.phase === "focus" ? <><Icon name="stop" size={16} /> Stop &amp; save</> : <><Icon name="skip" size={16} /> Skip break</>}</button>
        )}
      </div>
      <p className={`relative mt-4 text-xs text-muted transition-opacity duration-500 ${hidden ? "opacity-0" : ""}`}>Space to pause or resume · Esc to leave</p>

      {p.toast && <div className="absolute inset-x-0 bottom-8 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm font-bold text-bg shadow-lg">{p.toast}</div>}
    </div>
  );
}

function BgTile({ label, on, onClick, children }: { label: string; on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={on} className="group text-left">
      <div className={`aspect-video overflow-hidden rounded-2xl border-[3px] transition ${on ? "border-accent" : "border-transparent group-hover:border-line"}`}>{children}</div>
      <p className={`mt-1 truncate text-xs font-bold ${on ? "text-accent-ink" : "text-muted"}`}>{label}</p>
    </button>
  );
}
