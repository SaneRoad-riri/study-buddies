"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { getRoomId, onRoomChange } from "./room";
import { supabase } from "./supabase";

export type Subject = { id: number; name: string; created_by: string; color: string | null };

export const SUBJECT_COLORS = ["#7c6bd6", "#f08a5d", "#3fb68b", "#4a9be8", "#e8608a", "#e0a420", "#14b8a6", "#a16207", "#64748b"];
type State = { all: Subject[]; mine: Set<number>; ready: boolean };

// One shared store for the whole app, so every page sees the same subject list.
let state: State = { all: [], mine: new Set(), ready: false };
const listeners = new Set<() => void>();
const emit = (s: Partial<State>) => {
  state = { ...state, ...s };
  listeners.forEach((l) => l());
};
let started = false;

async function load() {
  const room = getRoomId();
  if (!room) return;
  const { data: u } = await supabase.auth.getSession();
  const uid = u.session?.user.id;
  const [subs, mine] = await Promise.all([
    supabase.from("subjects").select("id, name, created_by, color").eq("room_id", room).order("name"),
    uid ? supabase.from("profile_subjects").select("subject_id").eq("user_id", uid) : Promise.resolve({ data: [] as { subject_id: number }[] }),
  ]);
  if (getRoomId() !== room) return;
  emit({
    all: ((subs.data ?? []) as Subject[]).sort((a, b) => a.name.localeCompare(b.name)),
    mine: new Set((mine.data ?? []).map((r) => r.subject_id)),
    ready: true,
  });
}

let channel: ReturnType<typeof supabase.channel> | null = null;
function listen() {
  if (channel) supabase.removeChannel(channel);
  const room = getRoomId();
  channel = room
    ? supabase
        .channel(`subjects-list-${room}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "subjects", filter: `room_id=eq.${room}` }, () => load())
        .subscribe()
    : null;
}

function start() {
  if (started) return;
  started = true;
  load();
  listen();
  // each room has its own subjects
  onRoomChange(() => {
    emit({ all: [], mine: new Set(), ready: false });
    load();
    listen();
  });
}

export function useSubjects() {
  useEffect(start, []);
  const s = useSyncExternalStore(
    (l) => (listeners.add(l), () => listeners.delete(l)),
    () => state,
    () => state,
  );
  const mineNames = new Set(s.all.filter((x) => s.mine.has(x.id)).map((x) => x.name.toLowerCase()));
  return {
    ...s,
    names: s.all.map((x) => x.name),
    /** true if this subject is one of mine (case-insensitive) */
    isMine: (name: string | null) => !!name && mineNames.has(name.trim().toLowerCase()),
    hasMine: mineNames.size > 0,
    /** the subject's color (its own, or a steady default) */
    colorOf: (name: string | null) => {
      if (!name) return null;
      const x = s.all.find((a) => a.name.toLowerCase() === name.trim().toLowerCase());
      if (!x) return null;
      return x.color || SUBJECT_COLORS[x.id % SUBJECT_COLORS.length];
    },
    find: (name: string) => s.all.find((a) => a.name.toLowerCase() === name.trim().toLowerCase()) ?? null,
    similar: (name: string) => similarSubjects(name, s.all),
  };
}

export async function toggleMySubject(id: number, on: boolean) {
  const mine = new Set(state.mine);
  if (on) mine.add(id);
  else mine.delete(id);
  emit({ mine });
  const { error } = on
    ? await supabase.from("profile_subjects").insert({ subject_id: id })
    : await supabase.from("profile_subjects").delete().eq("subject_id", id).eq("user_id", (await supabase.auth.getSession()).data.session?.user.id ?? "");
  if (error && !error.message.includes("duplicate")) load();
}

/** Makes sure a subject is on the shared list and returns its proper spelling. Adds it to "my subjects" if it's new to me. */
export async function ensureSubject(raw: string): Promise<string | null> {
  const name = raw.trim().replace(/\s+/g, " ").slice(0, 40);
  if (!name) return null;
  let found = state.all.find((s) => s.name.toLowerCase() === name.toLowerCase());
  if (!found) {
    const { data } = await supabase.from("subjects").insert({ name, room_id: getRoomId() }).select("id, name, created_by, color").single();
    if (data) found = data as Subject;
    else {
      await load();
      found = state.all.find((s) => s.name.toLowerCase() === name.toLowerCase());
    }
    if (found) {
      emit({ all: [...state.all.filter((s) => s.id !== found!.id), found].sort((a, b) => a.name.localeCompare(b.name)) });
    }
  }
  if (found && !state.mine.has(found.id)) await toggleMySubject(found.id, true);
  return found?.name ?? name;
}

export async function deleteSubject(id: number) {
  await supabase.from("subjects").delete().eq("id", id);
  emit({ all: state.all.filter((s) => s.id !== id) });
}

/** "mine" or "all", remembered per browser. */
export function useScope() {
  const [scope, setScopeState] = useState<"mine" | "all">(() => {
    if (typeof window === "undefined") return "mine";
    return (localStorage.getItem("sb-scope") as "mine" | "all") || "mine";
  });
  const setScope = (s: "mine" | "all") => {
    setScopeState(s);
    localStorage.setItem("sb-scope", s);
  };
  return [scope, setScope] as const;
}

const norm = (x: string) => x.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
function lev(a: string, b: string) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}
/** Existing subjects that look like the same thing ("bio" ~ "Biology", "calc 2" ~ "Calculus 2", "biolgy" ~ "Biology"). */
export function similarSubjects(raw: string, all: Subject[]) {
  const q = norm(raw);
  if (q.length < 2) return [];
  const qt = q.split(" ");
  return all.filter((s) => {
    const n = norm(s.name);
    if (n === q) return false;
    const nt = n.split(" ");
    const tokenPrefix = qt.length === nt.length && qt.every((t, i) => nt[i].startsWith(t) || t.startsWith(nt[i]));
    const squashed = q.replace(/ /g, ""), ns = n.replace(/ /g, "");
    return tokenPrefix || ns.startsWith(squashed) || squashed.startsWith(ns) || (squashed.length >= 4 && lev(squashed, ns) <= 2);
  });
}

export async function renameSubject(id: number, name: string) {
  const { error } = await supabase.rpc("rename_subject", { sid: id, new_name: name });
  if (error) throw new Error(error.message);
  await load();
}
export async function mergeSubject(fromId: number, intoId: number) {
  const { error } = await supabase.rpc("merge_subject", { from_id: fromId, into_id: intoId });
  if (error) throw new Error(error.message);
  await load();
}
export async function setSubjectColor(id: number, color: string) {
  emit({ all: state.all.map((s) => (s.id === id ? { ...s, color } : s)) });
  const { error } = await supabase.from("subjects").update({ color }).eq("id", id);
  if (error) {
    await load();
    throw new Error(error.message);
  }
}
