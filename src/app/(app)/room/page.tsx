"use client";

import { useRooms } from "@/lib/room";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useMe } from "@/components/AppShell";
import { CritterFace, isCritter } from "@/components/Critters";
import { FocusWall } from "@/components/FocusWall";
import { Icon } from "@/components/Icon";
import { useLeaderboard, useMembers } from "@/lib/data";
import { type Status, useNow } from "@/lib/presence";
import { agoText, fmtMinutes, fullTime, startOfDay } from "@/lib/time";

type Tile = {
  id: string;
  name: string;
  avatar: string | null;
  emoji: string | null;
  accent: string | null;
  state: Status | "offline";
  subject: string;
  endAt: number | null;
  today: number;
  lastSeen: string | null;
};

const ORDER: Record<Tile["state"], number> = { studying: 0, break: 1, online: 2, idle: 3, offline: 4 };

function Countdown({ endAt }: { endAt: number }) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const s = Math.max(0, Math.round((endAt - now) / 1000));
  return <span className="tabular-nums">{String(Math.floor(s / 60)).padStart(2, "0")}:{String(s % 60).padStart(2, "0")} left</span>;
}

function Face({ t, size }: { t: Tile; size: number }) {
  const sleeping = t.state === "idle" || t.state === "offline";
  const bg = `color-mix(in oklab, ${t.accent || "var(--accent)"} 30%, white)`;
  if (isCritter(t.emoji)) return <CritterFace id={t.emoji!} size={size} bg={bg} sleeping={sleeping} />;
  if (t.avatar)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={t.avatar} alt="" width={size} height={size} referrerPolicy="no-referrer" className="rounded-full object-cover" style={{ width: size, height: size, filter: sleeping ? "saturate(.4) brightness(.92)" : undefined }} />;
  return (
    <div className="grid place-items-center rounded-full font-display font-bold text-white" style={{ width: size, height: size, background: t.accent || "var(--accent)", fontSize: size * 0.42 }}>
      {t.name[0]?.toUpperCase()}
    </div>
  );
}

function CallTile({ t, me, now }: { t: Tile; me: boolean; now: number }) {
  const tint = t.accent || "var(--accent)";
  const label =
    t.state === "studying" ? (t.subject ? `Studying ${t.subject}` : "Studying") : t.state === "break" ? "On a break" : t.state === "online" ? "Online" : t.state === "idle" ? "Sleeping on call" : t.lastSeen ? `Last seen ${agoText(t.lastSeen, now)}` : "Offline";

  return (
    <div
      className={`card relative flex flex-col items-center overflow-hidden px-4 pb-5 pt-7 text-center transition ${t.state === "offline" ? "opacity-55" : ""}`}
      style={{
        background: t.state === "offline" ? undefined : `color-mix(in oklab, ${tint} ${t.state === "studying" ? 16 : 8}%, var(--card))`,
        borderColor: t.state === "studying" ? tint : undefined,
        boxShadow: t.state === "studying" ? `0 0 0 3px color-mix(in oklab, ${tint} 30%, transparent)` : undefined,
      }}
    >
      {t.state === "studying" && (
        <span className="absolute left-3 top-3 inline-flex items-center gap-1 rounded-full bg-surface px-2 py-0.5 text-[11px] font-bold" style={{ color: tint }}>
          <span className="size-2 animate-pulse rounded-full" style={{ background: tint }} /> LIVE
        </span>
      )}
      {me && <span className="absolute right-3 top-3 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold text-on-accent">you</span>}

      <div className={`relative ${t.state === "studying" ? "study-bob" : ""}`}>
        <Face t={t} size={92} />
        {t.state === "studying" && (
          <span className="absolute -bottom-1 -right-2 grid size-10 place-items-center rounded-full border-2 border-surface bg-butter text-ink shadow">
            <Icon name="book" size={22} className="page-flip" />
          </span>
        )}
        {t.state === "break" && (
          <span className="absolute -bottom-1 -right-2 grid size-10 place-items-center rounded-full border-2 border-surface bg-peach text-ink shadow">
            <Icon name="coffee" size={22} />
          </span>
        )}
        {t.state === "online" && (
          <span className="absolute bottom-1 right-1 size-5 rounded-full border-[3px] border-surface" style={{ background: tint }} aria-hidden>
            <span className="absolute inset-0 animate-ping rounded-full opacity-40" style={{ background: tint }} />
          </span>
        )}
        {t.state === "idle" && (
          <span className="pointer-events-none absolute -right-3 -top-3 font-display font-bold text-muted" aria-hidden>
            <span className="zzz inline-block text-sm">z</span>
            <span className="zzz inline-block text-base" style={{ animationDelay: ".6s" }}>z</span>
            <span className="zzz inline-block text-lg" style={{ animationDelay: "1.2s" }}>Z</span>
          </span>
        )}
      </div>

      <p className="mt-4 max-w-full truncate font-display text-lg font-bold">{t.name}</p>
      <p title={t.state === "offline" && t.lastSeen ? fullTime(t.lastSeen) : undefined} className="max-w-full truncate text-sm font-semibold" style={{ color: t.state === "studying" || t.state === "online" ? `color-mix(in oklab, ${tint} 72%, var(--ink))` : "var(--muted)" }}>{label}</p>
      <p className="mt-1 text-xs text-muted">
        {t.endAt && (t.state === "studying" || t.state === "break") ? <Countdown endAt={t.endAt} /> : <>Today {fmtMinutes(t.today)}</>}
      </p>
    </div>
  );
}

export default function CallPage() {
  const { session, profile, name, buddies } = useMe();
  const today = useMemo(() => startOfDay(), []);
  const { rows } = useLeaderboard(today, useRooms().roomId);
  const members = useMembers();
  const now = useNow();
  const me = session.user.id;

  const tiles = useMemo(() => {
    const online = new Map(buddies.map((b) => [b.key, b]));
    const list: Tile[] = rows.map((r) => {
      const b = online.get(r.user_id);
      return {
        id: r.user_id,
        name: b?.name || r.display_name || "Friend",
        avatar: b?.avatar ?? r.avatar_url,
        emoji: b?.emoji ?? r.avatar_emoji,
        accent: b?.accent ?? r.accent,
        state: b ? b.status : "offline",
        subject: b?.subject ?? "",
        endAt: b?.endAt ?? null,
        today: r.minutes,
        lastSeen: members.get(r.user_id)?.last_seen ?? null,
      };
    });
    // you, even before the leaderboard loads
    if (!list.some((t) => t.id === me)) {
      const b = online.get(me);
      list.push({ id: me, name, avatar: profile.avatar_url, emoji: profile.avatar_emoji, accent: profile.accent, state: b?.status ?? "online", subject: b?.subject ?? "", endAt: b?.endAt ?? null, today: 0, lastSeen: null });
    }
    return list.sort((a, b) => (a.id === me ? -1 : b.id === me ? 1 : ORDER[a.state] - ORDER[b.state] || b.today - a.today || (b.lastSeen ?? "").localeCompare(a.lastSeen ?? "")));
  }, [rows, buddies, me, name, profile, members]);

  const count = (s: Tile["state"]) => tiles.filter((t) => t.state === s).length;
  const mine = tiles.find((t) => t.id === me);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Study call</h1>
          <p className="text-muted">Everyone with the site open is here. Start your focus timer and your friends will see you studying.</p>
        </div>
        {mine?.state === "studying" ? (
          <Link href="/timer" className="btn btn-ghost"><Icon name="timer" size={18} /> Open my timer</Link>
        ) : (
          <Link href="/timer" className="btn btn-primary"><Icon name="play" size={18} /> Start studying</Link>
        )}
      </div>

      <div className="mt-5 flex flex-wrap gap-2 text-sm font-bold">
        <span className="rounded-full bg-mint px-3 py-1">{count("studying")} studying</span>
        <span className="rounded-full bg-peach px-3 py-1">{count("break")} on a break</span>
        <span className="rounded-full bg-soft px-3 py-1 text-accent-ink">{count("online")} online</span>
        <span className="rounded-full bg-softer px-3 py-1">{count("idle")} sleeping</span>
        <span className="rounded-full border-[1.5px] border-line px-3 py-1 text-muted">{count("offline")} offline</span>
      </div>

      <section className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {tiles.map((t) => (
          <CallTile key={t.id} t={t} me={t.id === me} now={now} />
        ))}
      </section>

      {tiles.length <= 1 && (
        <p className="mt-6 rounded-2xl bg-softer p-4 text-sm text-muted">
          It&apos;s just you for now. Invite your friends from your profile page and they&apos;ll show up here.
        </p>
      )}

      <div className="mt-6"><FocusWall compact /></div>
    </div>
  );
}
