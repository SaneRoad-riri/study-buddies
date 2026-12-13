"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export type StudySession = { id: number; subject: string | null; minutes: number; started_at: string; ended_at: string };
export type Rank = { user_id: string; display_name: string | null; avatar_url: string | null; avatar_emoji: string | null; accent: string | null; minutes: number; sessions: number };

export function useMySessions(userId: string, since: Date) {
  const [rows, setRows] = useState<StudySession[]>([]);
  const [loading, setLoading] = useState(true);
  const iso = since.toISOString();

  const load = useCallback(async () => {
    const { data } = await supabase
      .from("study_sessions")
      .select("id, subject, minutes, started_at, ended_at")
      .eq("user_id", userId)
      .gte("ended_at", iso)
      .order("ended_at", { ascending: false });
    setRows(data ?? []);
    setLoading(false);
  }, [userId, iso]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  return { rows, loading, reload: load };
}

export function useLeaderboard(since: Date) {
  const [rows, setRows] = useState<Rank[]>([]);
  const rowsRef = useRef<Rank[]>([]);
  const [loading, setLoading] = useState(true);
  const iso = since.toISOString();

  useEffect(() => {
    let live = true;
    const load = () =>
      supabase.rpc("leaderboard", { since: iso }).then(({ data }) => {
        if (!live) return;
        rowsRef.current = (data as Rank[]) ?? [];
        setRows(rowsRef.current);
        setLoading(false);
      });
    load();
    // refresh when anyone logs a session
    const ch = supabase
      .channel(`lb-${iso}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "study_sessions" }, load)
      // a new friend joining, or someone changing their name or picture
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (p) => {
        const r = p.new as (Partial<Rank> & { id?: string; member?: boolean }) | undefined;
        if (!r?.id) return;
        const cur = rowsRef.current.find((x) => x.user_id === r.id);
        const changed = r.member
          ? !cur || cur.display_name !== r.display_name || cur.avatar_url !== r.avatar_url || cur.avatar_emoji !== r.avatar_emoji || cur.accent !== r.accent
          : !!cur;
        if (changed) load();
      })
      .subscribe();
    // backup for when profile changes aren't streamed: the member list found someone new
    const unsub = subscribeMembers(() => {
      if (rowsRef.current.length && [...members.keys()].some((id) => !rowsRef.current.some((r) => r.user_id === id))) load();
    });
    return () => {
      unsub();
      live = false;
      supabase.removeChannel(ch);
    };
  }, [iso]);

  return { rows, loading };
}

export async function logSession(subject: string, minutes: number, startedAt: Date) {
  return supabase.from("study_sessions").insert({
    subject: subject.trim() || null,
    minutes: Math.max(1, Math.min(180, Math.round(minutes))),
    started_at: startedAt.toISOString(),
  });
}

export type Member = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  avatar_emoji: string | null;
  accent: string | null;
  /** When they last had the site open (kept fresh about once a minute while they do). */
  last_seen: string | null;
};

const MEMBER_COLS = "id, display_name, avatar_url, avatar_emoji, accent, last_seen";
let members = new Map<string, Member>();
let membersLoad: Promise<void> | null = null;
let membersLoaded = false;
let membersChannel: ReturnType<typeof supabase.channel> | null = null;
let lastRefresh = 0;
const memberSubs = new Set<() => void>();

function setMembers(next: Map<string, Member>) {
  members = next;
  memberSubs.forEach((f) => f());
}

/** Load the squad again from the database. */
export function refreshMembers() {
  lastRefresh = Date.now();
  membersLoad = Promise.resolve(supabase.from("profiles").select(MEMBER_COLS).eq("member", true)).then(({ data, error }) => {
    if (error) return;
    membersLoaded = true;
    setMembers(new Map((data ?? []).map((m) => [m.id, m as Member])));
  });
  return membersLoad;
}

/** Says you're here right now, for "Last seen". The server skips it if it was done in the last 45s. */
export function markSeen() {
  return Promise.resolve(supabase.rpc("touch_last_seen")).then(
    () => {},
    () => {},
  );
}

/** Someone we don't know yet showed up (a new message, presence, a score): reload the squad, at most every 5s. */
export function noteMemberIds(ids: Iterable<string>) {
  if (!membersLoaded) return;
  for (const id of ids)
    if (id && !members.has(id)) {
      if (Date.now() - lastRefresh > 5000) refreshMembers();
      return;
    }
}

function sameMember(a: Member | undefined, b: Member) {
  return !!a && a.display_name === b.display_name && a.avatar_url === b.avatar_url && a.avatar_emoji === b.avatar_emoji && a.accent === b.accent && a.last_seen === b.last_seen;
}

/** One channel for the whole visit: new friends joining and profile edits show up without a reload. */
function watchMembers() {
  if (membersChannel || typeof window === "undefined") return;
  membersChannel = supabase
    .channel("members-live")
    .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (p) => {
      const r = p.new as (Member & { member?: boolean }) | undefined;
      if (!r?.id) return;
      if (!r.member) {
        if (!members.has(r.id)) return;
        const next = new Map(members);
        next.delete(r.id);
        setMembers(next);
        return;
      }
      const m: Member = { id: r.id, display_name: r.display_name, avatar_url: r.avatar_url, avatar_emoji: r.avatar_emoji, accent: r.accent, last_seen: r.last_seen ?? null };
      if (sameMember(members.get(r.id), m)) return;
      setMembers(new Map(members).set(r.id, m));
    })
    .subscribe((status) => {
      // catch up on anything missed while the channel was down
      if (status === "SUBSCRIBED" && membersLoaded) refreshMembers();
    });
  // if the socket slept (phone locked, laptop closed), catch up when the tab comes back
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastRefresh > 60000) refreshMembers();
  });
}

function subscribeMembers(cb: () => void) {
  memberSubs.add(cb);
  watchMembers();
  if (!membersLoad) refreshMembers();
  return () => {
    memberSubs.delete(cb);
  };
}
const NO_MEMBERS = new Map<string, Member>();

/** Everyone in the squad, by id. Live: new friends appear without reloading the page. */
export function useMembers() {
  return useSyncExternalStore(subscribeMembers, () => members, () => NO_MEMBERS);
}

export type EventKind = "exam" | "study" | "deadline" | "other";
export type StudyEvent = { id: number; owner_id: string; title: string; kind: EventKind; starts_at: string; note: string | null; subject: string | null; color: string | null; created_at: string };

export const KINDS: Record<EventKind, { label: string; bg: string; dot: string }> = {
  exam: { label: "Exam", bg: "bg-peach", dot: "#f08a7e" },
  study: { label: "Study session", bg: "bg-mint", dot: "#5bbf94" },
  deadline: { label: "Deadline", bg: "bg-butter", dot: "#e0b23c" },
  other: { label: "Other", bg: "bg-softer", dot: "var(--accent)" },
};

/** Shared calendar events from `from` (inclusive) to `to` (exclusive), live-updated. */
export function useEvents(from: Date, to: Date | null) {
  const [rows, setRows] = useState<StudyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const fromIso = from.toISOString();
  const toIso = to?.toISOString() ?? null;
  const reload = useCallback(async () => {
    let q = supabase.from("events").select("*").gte("starts_at", fromIso).order("starts_at").limit(300);
    if (toIso) q = q.lt("starts_at", toIso);
    const { data } = await q;
    setRows((data ?? []) as StudyEvent[]);
    setLoading(false);
  }, [fromIso, toIso]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const ch = supabase
      .channel(`events-${fromIso}-${toIso}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "events" }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [reload, fromIso, toIso]);
  return { rows, loading, reload };
}

export function daysUntil(iso: string) {
  const a = new Date();
  a.setHours(0, 0, 0, 0);
  const b = new Date(iso);
  b.setHours(0, 0, 0, 0);
  return Math.round((b.getTime() - a.getTime()) / 86400000);
}

export function whenLabel(iso: string) {
  const d = daysUntil(iso);
  if (d === 0) return "Today";
  if (d === 1) return "Tomorrow";
  if (d > 1 && d < 7) return `In ${d} days`;
  return new Date(iso).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
}
