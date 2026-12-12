"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

export type Subject = { id: number; name: string; created_by: string };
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
  const { data: u } = await supabase.auth.getSession();
  const uid = u.session?.user.id;
  const [subs, mine] = await Promise.all([
    supabase.from("subjects").select("id, name, created_by").order("name"),
    uid ? supabase.from("profile_subjects").select("subject_id").eq("user_id", uid) : Promise.resolve({ data: [] as { subject_id: number }[] }),
  ]);
  emit({
    all: ((subs.data ?? []) as Subject[]).sort((a, b) => a.name.localeCompare(b.name)),
    mine: new Set((mine.data ?? []).map((r) => r.subject_id)),
    ready: true,
  });
}

function start() {
  if (started) return;
  started = true;
  load();
  supabase
    .channel("subjects-list")
    .on("postgres_changes", { event: "*", schema: "public", table: "subjects" }, () => load())
    .subscribe();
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
    const { data } = await supabase.from("subjects").insert({ name }).select("id, name, created_by").single();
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
