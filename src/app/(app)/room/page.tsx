"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { SoundPanel } from "@/components/SoundPanel";
import { playAlarm } from "@/lib/sound";
import { logSession } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { fmtMinutes } from "@/lib/time";

type Phase = "focus" | "short" | "long";
type Room = {
  phase: Phase;
  focus_len: number;
  ends_at: string | null;
  paused_left: number | null;
  round: number;
  topic: string | null;
  updated_by: string | null;
};
type Member = { key: string; name: string; avatar: string | null; emoji: string | null; accent: string | null };

const LABEL: Record<Phase, string> = { focus: "Focus", short: "Short break", long: "Long break" };
const BREAK_LEN: Record<Phase, number> = { focus: 0, short: 5, long: 15 };
const COLS = "phase, focus_len, ends_at, paused_left, round, topic, updated_by";

export default function RoomPage() {
  const { session, profile, name } = useMe();
  const me = session.user.id;
  const [room, setRoom] = useState<Room | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [left, setLeft] = useState(0);
  const [topic, setTopic] = useState("");
  const [toast, setToast] = useState("");
  const [error, setError] = useState("");
  const offset = useRef(0); // server clock minus this device's clock
  const joinedAt = useRef(0);
  const handledEnd = useRef<string | null>(null);
  const lastPhase = useRef<string | null>(null);

  const now = () => Date.now() + offset.current;

  const flash = (m: string) => {
    setToast(m);
    setTimeout(() => setToast(""), 3500);
  };

  // load + live updates
  useEffect(() => {
    joinedAt.current = Date.now();
    const t0 = Date.now();
    supabase.rpc("server_now").then(({ data }) => {
      if (data) offset.current = new Date(data as string).getTime() - (t0 + Date.now()) / 2;
    });
    supabase
      .from("room")
      .select(COLS)
      .single()
      .then(({ data, error }) => {
        if (error) setError(error.message);
        else {
          setRoom(data as Room);
          setTopic(data.topic ?? "");
        }
      });
    const ch = supabase
      .channel("room-row")
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "room" }, (p) => {
        const r = p.new as Room;
        setRoom(r);
        setTopic((t) => (document.activeElement?.id === "room-topic" ? t : r.topic ?? ""));
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  // who's in the room
  useEffect(() => {
    const ch = supabase.channel("study-room", { config: { presence: { key: me } } });
    ch.on("presence", { event: "sync" }, () => {
      const state = ch.presenceState<Omit<Member, "key">>();
      setMembers(Object.entries(state).map(([key, metas]) => ({ key, ...metas[0] })));
    }).subscribe((status) => {
      if (status === "SUBSCRIBED")
        ch.track({ name, avatar: profile.avatar_url, emoji: profile.avatar_emoji, accent: profile.accent });
    });
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me, name, profile.avatar_url, profile.avatar_emoji, profile.accent]);

  // chime when the phase changes
  useEffect(() => {
    if (!room) return;
    const key = `${room.phase}-${room.round}`;
    if (lastPhase.current && lastPhase.current !== key) playAlarm();
    lastPhase.current = key;
  }, [room]);

  const update = useCallback(
    async (patch: Partial<Room>) => {
      const { error } = await supabase.from("room").update({ ...patch, updated_by: me, updated_at: new Date(now()).toISOString() }).eq("id", 1);
      if (error) flash("Couldn't update the room: " + error.message);
    },
     
    [me],
  );

  const roundEnded = useCallback(
    async (r: Room) => {
      if (!r.ends_at || handledEnd.current === r.ends_at) return;
      handledEnd.current = r.ends_at;
      const end = new Date(r.ends_at).getTime();
      const overdue = now() - end;
      if (overdue > 60_000) {
        // nobody was here when it finished: just reset the room
        await supabase.from("room").update({ phase: "focus", ends_at: null, paused_left: r.focus_len * 60 }).eq("id", 1).eq("ends_at", r.ends_at);
        return;
      }
      if (r.phase === "focus") {
        const start = Math.max(end - r.focus_len * 60_000, joinedAt.current + offset.current);
        const minutes = Math.round((end - start) / 60_000);
        if (minutes >= 1) {
          const { error } = await logSession(r.topic || "Study room", minutes, new Date(start));
          flash(error ? "Couldn't save your time. Please try again." : `+${fmtMinutes(minutes)} added to your hours`);
        }
      }
      await supabase.rpc("room_advance", { expected_ends_at: r.ends_at });
    },
     
    [],
  );

  // tick
  useEffect(() => {
    if (!room) return;
    const tick = () => {
      if (room.ends_at) {
        const s = Math.max(0, Math.round((new Date(room.ends_at).getTime() - now()) / 1000));
        setLeft(s);
        if (s === 0) roundEnded(room);
      } else setLeft(room.paused_left ?? room.focus_len * 60);
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
     
  }, [room, roundEnded]);

  useEffect(() => {
    if (!room?.ends_at) return;
    const mm = String(Math.floor(left / 60)).padStart(2, "0");
    const ss = String(left % 60).padStart(2, "0");
    document.title = `${mm}:${ss} · Study room`;
    return () => {
      document.title = "Study Buddies";
    };
  }, [left, room?.ends_at]);

  if (error)
    return (
      <div className="card mx-auto mt-10 max-w-md p-8 text-center">
        <Mascot size={64} mood="sleepy" />
        <p className="mt-3 font-bold">Couldn&apos;t open the study room.</p>
        <p className="text-sm text-muted">{error}</p>
      </div>
    );
  if (!room)
    return (
      <div className="grid h-80 place-items-center">
        <div className="floaty"><Mascot size={64} mood="sleepy" /></div>
      </div>
    );

  const running = !!room.ends_at;
  const total = room.phase === "focus" ? room.focus_len * 60 : BREAK_LEN[room.phase] * 60;
  const fresh = !running && room.phase === "focus" && (room.paused_left ?? total) === total;
  const pct = 1 - left / total;
  const R = 120;
  const C = 2 * Math.PI * R;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const others = members.filter((m) => m.key !== me);

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="font-display text-3xl font-bold">Study room</h1>
      <p className="text-muted">One shared pomodoro for the whole squad. Anyone here can start, pause or skip, and everyone&apos;s time counts.</p>

      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_300px]">
        <section className={`card relative overflow-hidden p-6 sm:p-10 ${room.phase === "focus" ? "bg-surface" : "bg-mint"}`}>
          <div className="mx-auto max-w-sm">
            <input
              id="room-topic"
              value={topic}
              onChange={(e) => setTopic(e.target.value)}
              onBlur={() => topic !== (room.topic ?? "") && update({ topic: topic.trim() || null })}
              onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
              maxLength={80}
              placeholder="What's the squad studying? (optional)"
              className="input text-center font-semibold"
            />
          </div>

          <div className="relative mx-auto mt-8 grid size-[280px] place-items-center">
            <svg viewBox="0 0 280 280" className="absolute inset-0 -rotate-90">
              <circle cx="140" cy="140" r={R} fill="none" stroke="var(--softer)" strokeWidth="18" />
              <circle cx="140" cy="140" r={R} fill="none" stroke="var(--accent)" strokeWidth="18" strokeLinecap="round" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} style={{ transition: "stroke-dashoffset .3s linear" }} />
            </svg>
            <div className="text-center">
              <div className={running ? "floaty" : ""}><Mascot size={56} mood={room.phase === "focus" ? (running ? "happy" : "wow") : "sleepy"} /></div>
              <p className="font-display text-6xl font-bold tabular-nums">{mm}:{ss}</p>
              <p className="text-sm font-bold text-muted">{LABEL[room.phase]} · round {(room.round % 4) + 1} of 4</p>
            </div>
          </div>

          {fresh && (
            <div className="mt-6 flex justify-center gap-2">
              {[15, 25, 45, 60].map((m) => (
                <button
                  key={m}
                  onClick={() => update({ focus_len: m, paused_left: m * 60 })}
                  className={`whitespace-nowrap rounded-full border-[1.5px] px-3 py-1 text-sm font-bold ${room.focus_len === m ? "border-accent bg-softer text-accent-ink" : "border-line text-muted"}`}
                >
                  {m} min
                </button>
              ))}
            </div>
          )}

          <div className="mt-8 flex flex-wrap justify-center gap-3">
            {running ? (
              <button onClick={() => update({ ends_at: null, paused_left: left })} className="btn btn-primary min-w-36"><Icon name="pause" size={18} /> Pause for everyone</button>
            ) : (
              <button
                onClick={() => {
                  joinedAt.current = Math.min(joinedAt.current, Date.now());
                  update({ ends_at: new Date(now() + (room.paused_left ?? total) * 1000).toISOString(), paused_left: null });
                }}
                className="btn btn-primary min-w-36"
              >
                <Icon name="play" size={18} /> {fresh ? "Start together" : "Resume"}
              </button>
            )}
            {!fresh && (
              <button onClick={() => supabase.rpc("room_advance", { expected_ends_at: room.ends_at })} className="btn btn-ghost">
                <Icon name="skip" size={16} /> {room.phase === "focus" ? "Skip to break" : "Skip break"}
              </button>
            )}
            {!fresh && room.phase === "focus" && (
              <button onClick={() => update({ ends_at: null, paused_left: room.focus_len * 60 })} className="btn btn-ghost"><Icon name="reset" size={17} /> Reset</button>
            )}
          </div>
          <p className="mt-4 text-center text-xs text-muted">Skipping or resetting a focus round doesn&apos;t save it. Your time is saved when a focus round finishes while you&apos;re on this page.</p>

          {toast && <div className="absolute inset-x-0 top-4 mx-auto w-fit rounded-full bg-ink px-4 py-2 text-sm font-bold text-bg shadow-lg">{toast}</div>}
        </section>

        <aside className="space-y-6">
        <div className="card h-fit p-5">
          <p className="font-display text-lg font-bold">In the room ({members.length || 1})</p>
          <ul className="mt-3 space-y-3">
            <li className="flex items-center gap-3">
              <Avatar name={name} url={profile.avatar_url} emoji={profile.avatar_emoji} accent={profile.accent} size={36} />
              <p className="truncate font-bold">{name} <span className="text-xs font-semibold text-muted">(you)</span></p>
            </li>
            {others.map((m) => (
              <li key={m.key} className="flex items-center gap-3">
                <Avatar name={m.name} url={m.avatar} emoji={m.emoji} accent={m.accent} size={36} />
                <p className="truncate font-bold">{m.name}</p>
              </li>
            ))}
          </ul>
          {others.length === 0 && <p className="mt-4 rounded-2xl bg-softer p-3 text-sm text-muted">It&apos;s just you for now. Send your friends a message to hop in!</p>}
        </div>
        <SoundPanel />
        </aside>
      </div>
    </div>
  );
}
