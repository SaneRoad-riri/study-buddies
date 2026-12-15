"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { getRoomId, onRoomChange, type Role } from "./room";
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

export function useLeaderboard(since: Date, room: string | null) {
  const [rows, setRows] = useState<Rank[]>([]);
  const rowsRef = useRef<Rank[]>([]);
  const [loading, setLoading] = useState(true);
  const iso = since.toISOString();

  useEffect(() => {
    if (!room) return;
    let live = true;
    const load = () =>
      supabase.rpc("leaderboard", { since: iso, room }).then(({ data }) => {
        if (!live) return;
        rowsRef.current = (data as Rank[]) ?? [];
        setRows(rowsRef.current);
        setLoading(false);
      });
    load();
    // refresh when anyone logs a session
    const ch = supabase
      .channel(`lb-${room}-${iso}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "study_sessions" }, load)
      // a new friend joining, or someone changing their name or picture
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, (p) => {
        const r = p.new as (Partial<Rank> & { id?: string }) | undefined;
        if (!r?.id) return;
        const cur = rowsRef.current.find((x) => x.user_id === r.id);
        if (cur && (cur.display_name !== r.display_name || cur.avatar_url !== r.avatar_url || cur.avatar_emoji !== r.avatar_emoji || cur.accent !== r.accent)) load();
      })
      .subscribe();
    // someone joined or left the room
    const unsub = subscribeMembers(() => {
      const ids = new Set(members.keys());
      if (rowsRef.current.length && (ids.size !== rowsRef.current.length || rowsRef.current.some((r) => !ids.has(r.user_id)))) load();
    });
    return () => {
      unsub();
      live = false;
      supabase.removeChannel(ch);
    };
  }, [iso, room]);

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
  /** Their role in the current room. */
  role: Role;
};

const MEMBER_COLS = "id, display_name, avatar_url, avatar_emoji, accent, last_seen";
let members = new Map<string, Member>();
let membersRoom: string | null = null;
let membersLoad: Promise<void> | null = null;
let membersLoaded = false;
let membersChannel: ReturnType<typeof supabase.channel> | null = null;
let lastRefresh = 0;
const memberSubs = new Set<() => void>();

function setMembers(next: Map<string, Member>) {
  members = next;
  memberSubs.forEach((f) => f());
}

/** Load the current room's people again from the database. */
export function refreshMembers() {
  lastRefresh = Date.now();
  const room = getRoomId();
  if (!room) {
    membersLoad = Promise.resolve();
    return membersLoad;
  }
  membersLoad = Promise.resolve(supabase.from("room_members").select(`role, profiles(${MEMBER_COLS})`).eq("room_id", room)).then(({ data, error }) => {
    if (error || getRoomId() !== room) return;
    membersLoaded = true;
    type Row = { role: Role; profiles: Omit<Member, "role"> | null };
    setMembers(new Map(((data ?? []) as unknown as Row[]).filter((r) => r.profiles).map((r) => [r.profiles!.id, { ...r.profiles!, role: r.role }])));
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

/** Someone we don't know yet showed up (a new message, presence, a score): reload the room, at most every 5s. */
export function noteMemberIds(ids: Iterable<string>) {
  if (!membersLoaded) return;
  for (const id of ids)
    if (id && !members.has(id)) {
      if (Date.now() - lastRefresh > 5000) refreshMembers();
      return;
    }
}

function sameMember(a: Member | undefined, b: Omit<Member, "role">) {
  return !!a && a.display_name === b.display_name && a.avatar_url === b.avatar_url && a.avatar_emoji === b.avatar_emoji && a.accent === b.accent && a.last_seen === b.last_seen;
}

/** One channel per room: people joining or leaving and profile edits show up without a reload. */
function watchMembers() {
  if (typeof window === "undefined") return;
  const room = getRoomId();
  if (membersChannel && membersRoom === room) return;
  if (membersChannel) supabase.removeChannel(membersChannel);
  membersChannel = null;
  membersRoom = room;
  if (!room) return;
  membersChannel = supabase
    .channel(`members-live-${room}`)
    .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `room_id=eq.${room}` }, () => refreshMembers())
    // a DELETE only carries the key, so reload on any change
    .on("postgres_changes", { event: "DELETE", schema: "public", table: "room_members" }, () => refreshMembers())
    .on("postgres_changes", { event: "UPDATE", schema: "public", table: "profiles" }, (p) => {
      const r = p.new as Omit<Member, "role"> | undefined;
      if (!r?.id || !members.has(r.id)) return;
      const cur = members.get(r.id)!;
      const m = { id: r.id, display_name: r.display_name, avatar_url: r.avatar_url, avatar_emoji: r.avatar_emoji, accent: r.accent, last_seen: r.last_seen ?? null };
      if (sameMember(cur, m)) return;
      setMembers(new Map(members).set(r.id, { ...m, role: cur.role }));
    })
    .subscribe((status) => {
      // catch up on anything missed while the channel was down
      if (status === "SUBSCRIBED" && membersLoaded) refreshMembers();
    });
}

let watching = false;
function startWatching() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  onRoomChange(() => {
    membersLoaded = false;
    setMembers(new Map());
    watchMembers();
    refreshMembers();
  });
  // if the socket slept (phone locked, laptop closed), catch up when the tab comes back
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - lastRefresh > 60000) refreshMembers();
  });
}

function subscribeMembers(cb: () => void) {
  memberSubs.add(cb);
  startWatching();
  watchMembers();
  if (!membersLoad || (!membersLoaded && getRoomId())) refreshMembers();
  return () => {
    memberSubs.delete(cb);
  };
}
const NO_MEMBERS = new Map<string, Member>();

/** Everyone in the current room, by id. Live: new friends appear without reloading the page. */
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
export function useEvents(from: Date, to: Date | null, room: string | null) {
  const [rows, setRows] = useState<StudyEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const fromIso = from.toISOString();
  const toIso = to?.toISOString() ?? null;
  const reload = useCallback(async () => {
    if (!room) return;
    let q = supabase.from("events").select("*").eq("room_id", room).gte("starts_at", fromIso).order("starts_at").limit(300);
    if (toIso) q = q.lt("starts_at", toIso);
    const { data } = await q;
    setRows((data ?? []) as StudyEvent[]);
    setLoading(false);
  }, [fromIso, toIso, room]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    const ch = supabase
      .channel(`events-${fromIso}-${toIso}-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: room ? `room_id=eq.${room}` : undefined }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [reload, fromIso, toIso, room]);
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
