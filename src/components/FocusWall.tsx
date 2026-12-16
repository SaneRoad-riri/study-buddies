"use client";

import { useRooms } from "@/lib/room";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { useMembers } from "@/lib/data";
import { supabase } from "@/lib/supabase";
import { startOfDay } from "@/lib/time";

type Post = { id: number; user_id: string; body: string; done: boolean; created_at: string };
type Cheer = { post_id: number; user_id: string };

/** "Focus together" wall: what everyone is working on today, with cheers. */
export function FocusWall({ compact = false }: { compact?: boolean }) {
  const { session, profile, name } = useMe();
  const me = session.user.id;
  const members = useMembers();
  const { roomId } = useRooms();
  const [posts, setPosts] = useState<Post[]>([]);
  const [cheers, setCheers] = useState<Cheer[]>([]);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const since = useMemo(() => startOfDay().toISOString(), []);

  const load = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase.from("focus_posts").select("id, user_id, body, done, created_at").eq("room_id", roomId).gte("created_at", since).order("created_at");
    const ps = (data ?? []) as Post[];
    setPosts(ps);
    if (ps.length) {
      const { data: c } = await supabase.from("focus_cheers").select("post_id, user_id").in("post_id", ps.map((p) => p.id));
      setCheers((c ?? []) as Cheer[]);
    } else setCheers([]);
  }, [since, roomId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
    const ch = supabase
      .channel(`focus-wall-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "focus_posts", filter: roomId ? `room_id=eq.${roomId}` : undefined }, () => load())
      .on("postgres_changes", { event: "*", schema: "public", table: "focus_cheers" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [load, roomId]);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    const { data } = await supabase.from("focus_posts").insert({ body: body.slice(0, 200), room_id: roomId }).select("id, user_id, body, done, created_at").single();
    if (data) setPosts((p) => (p.some((x) => x.id === data.id) ? p : [...p, data as Post]));
    setText("");
    setBusy(false);
  }
  async function toggleDone(p: Post) {
    setPosts((ps) => ps.map((x) => (x.id === p.id ? { ...x, done: !p.done } : x)));
    await supabase.from("focus_posts").update({ done: !p.done }).eq("id", p.id);
  }
  async function remove(p: Post) {
    setPosts((ps) => ps.filter((x) => x.id !== p.id));
    await supabase.from("focus_posts").delete().eq("id", p.id);
  }
  async function cheer(p: Post) {
    const mine = cheers.some((c) => c.post_id === p.id && c.user_id === me);
    setCheers((cs) => (mine ? cs.filter((c) => !(c.post_id === p.id && c.user_id === me)) : [...cs, { post_id: p.id, user_id: me }]));
    if (mine) await supabase.from("focus_cheers").delete().eq("post_id", p.id).eq("user_id", me);
    else await supabase.from("focus_cheers").insert({ post_id: p.id });
  }

  // one row per person, me first
  const people = [...new Set([me, ...posts.map((p) => p.user_id)])].filter((u) => u === me || posts.some((p) => p.user_id === u));
  const doneCount = posts.filter((p) => p.done).length;

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="font-display text-xl font-bold">Today&apos;s focus</h2>
          <p className="text-sm text-muted">What is everyone working on today? Cheer each other on.</p>
        </div>
        {posts.length > 0 && <span className="rounded-full bg-mint px-3 py-1 text-xs font-bold">{doneCount} of {posts.length} done</span>}
      </div>

      <form onSubmit={post} className="mt-4 flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={200} placeholder="Today I'm going to... (finish chapter 3)" className="input flex-1" />
        <button disabled={busy || !text.trim()} className="btn btn-primary shrink-0 disabled:opacity-50"><Icon name="plus" size={17} /> Post</button>
      </form>

      <ul className={`mt-4 space-y-4 ${compact ? "max-h-80 overflow-y-auto pr-1" : ""}`}>
        {people.map((uid) => {
          const m = members.get(uid);
          const isMe = uid === me;
          const theirs = posts.filter((p) => p.user_id === uid);
          if (!theirs.length && isMe) return null;
          const who = isMe ? name : m?.display_name || "Friend";
          return (
            <li key={uid} className="flex gap-3">
              <Avatar name={who} url={isMe ? profile.avatar_url : m?.avatar_url} emoji={isMe ? profile.avatar_emoji : m?.avatar_emoji} accent={isMe ? profile.accent : m?.accent} size={36} />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-bold">{isMe ? "You" : who.split(" ")[0]}</p>
                <ul className="mt-1 space-y-1.5">
                  {theirs.map((p) => {
                    const n = cheers.filter((c) => c.post_id === p.id).length;
                    const cheered = cheers.some((c) => c.post_id === p.id && c.user_id === me);
                    return (
                      <li key={p.id} className="group flex items-start gap-2">
                        {isMe ? (
                          <button
                            onClick={() => toggleDone(p)}
                            aria-label={p.done ? "Mark not done" : "Mark done"}
                            className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md border-2 transition ${p.done ? "border-[#3fb68b] bg-[#3fb68b] text-white" : "border-line hover:border-accent"}`}
                          >
                            {p.done && <Icon name="check" size={13} />}
                          </button>
                        ) : (
                          <span className={`mt-0.5 grid size-5 shrink-0 place-items-center rounded-md ${p.done ? "bg-[#3fb68b] text-white" : "border-2 border-line"}`}>
                            {p.done && <Icon name="check" size={13} />}
                          </span>
                        )}
                        <span className={`min-w-0 flex-1 break-words ${p.done ? "text-muted line-through" : ""}`}>{p.body}</span>
                        {isMe ? (
                          <>
                            {n > 0 && <span className="shrink-0 rounded-full bg-butter px-2 py-0.5 text-xs font-bold">{n} cheer{n === 1 ? "" : "s"}</span>}
                            <button onClick={() => remove(p)} className="shrink-0 rounded-full p-0.5 text-muted opacity-0 transition hover:text-red-500 focus:opacity-100 group-hover:opacity-100" aria-label="Delete">
                              <Icon name="close" size={15} />
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() => cheer(p)}
                            className={`inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold transition ${cheered ? "bg-accent text-on-accent" : "bg-softer text-accent-ink hover:bg-soft"}`}
                          >
                            <Icon name="sparkle" size={13} /> {cheered ? "Cheered" : "Cheer"}{n > 0 ? ` ${n}` : ""}
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </li>
          );
        })}
        {posts.length === 0 && <li className="rounded-2xl bg-softer p-3 text-sm text-muted">Nobody has posted yet today. Be the first!</li>}
      </ul>
    </section>
  );
}
