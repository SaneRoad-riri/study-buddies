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
