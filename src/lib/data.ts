"use client";

import { useCallback, useEffect, useState } from "react";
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
  const [loading, setLoading] = useState(true);
  const iso = since.toISOString();

  useEffect(() => {
    let live = true;
    const load = () =>
      supabase.rpc("leaderboard", { since: iso }).then(({ data }) => {
        if (!live) return;
        setRows((data as Rank[]) ?? []);
        setLoading(false);
      });
    load();
    // refresh when anyone logs a session
    const ch = supabase
      .channel(`lb-${iso}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "study_sessions" }, load)
      .subscribe();
    return () => {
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

export type Member = { id: string; display_name: string | null; avatar_url: string | null; avatar_emoji: string | null; accent: string | null };

let membersCache: Promise<Map<string, Member>> | null = null;
/** Everyone in the squad, by id (cached for the visit). */
export function useMembers() {
  const [map, setMap] = useState<Map<string, Member>>(new Map());
  useEffect(() => {
    if (!membersCache)
      membersCache = Promise.resolve(
        supabase.from("profiles").select("id, display_name, avatar_url, avatar_emoji, accent").eq("member", true),
      ).then(({ data }) => new Map((data ?? []).map((m) => [m.id, m as Member])));
    membersCache.then(setMap);
  }, []);
  return map;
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
