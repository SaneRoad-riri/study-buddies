"use client";

import { useEffect, useRef, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { useMembers } from "@/lib/data";
import { notifyChat } from "@/lib/push";
import { supabase } from "@/lib/supabase";

type Message = { id: number; user_id: string; body: string; created_at: string };

const LIMIT = 150;

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+|@[\p{L}\p{N}_]+)/gu);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="break-all underline underline-offset-2">{p}</a>
        ) : p.startsWith("@") && p.length > 1 ? (
          <b key={i} className="font-extrabold">{p}</b>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

function dayLabel(d: Date) {
  const t = new Date();
  const y = new Date();
  y.setDate(t.getDate() - 1);
  if (d.toDateString() === t.toDateString()) return "Today";
  if (d.toDateString() === y.toDateString()) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" });
}

export default function Chat() {
  const { session, buddies } = useMe();
  const me = session.user.id;
  const members = useMembers();
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);

  useEffect(() => {
    let alive = true;
    supabase
      .from("messages")
      .select("id, user_id, body, created_at")
      .order("created_at", { ascending: false })
      .limit(LIMIT)
      .then(({ data }) => {
        if (!alive) return;
        setMsgs(((data ?? []) as Message[]).reverse());
        setLoading(false);
      });
    const ch = supabase
      .channel(`chat-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (p) => {
        const m = p.new as Message;
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m].slice(-LIMIT * 2)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (p) => {
        const id = (p.old as { id?: number }).id;
        setMsgs((cur) => cur.filter((x) => x.id !== id));
      })
      .subscribe();
    return () => {
      alive = false;
      supabase.removeChannel(ch);
    };
  }, []);

  // keep the newest message in view, unless you scrolled up to read
  useEffect(() => {
    const el = list.current;
    if (el && stick.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const mentionQuery = /(?:^|\s)@([\p{L}\p{N}_]*)$/u.exec(text)?.[1]?.toLowerCase() ?? null;
  const suggestions =
    mentionQuery === null
      ? []
      : [...members.values()].filter((m) => m.id !== me && m.display_name && m.display_name.toLowerCase().startsWith(mentionQuery)).slice(0, 5);
  function pickMention(name: string) {
    setText((t) => t.replace(/@([\p{L}\p{N}_]*)$/u, `@${name} `));
    box.current?.focus();
  }

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError("");
    const { data, error } = await supabase.from("messages").insert({ body: body.slice(0, 2000) }).select("id, user_id, body, created_at").single();
    setSending(false);
    if (error) return setError("Couldn't send. Check your connection and try again.");
    setText("");
    stick.current = true;
    const m = data as Message;
    notifyChat(m.id);
    setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
  }

  async function remove(id: number) {
    if (!confirm("Delete this message?")) return;
    const { error } = await supabase.from("messages").delete().eq("id", id);
    if (!error) setMsgs((cur) => cur.filter((x) => x.id !== id));
  }

  const online = buddies.length;

  return (
    <div className="mx-auto flex h-[calc(100dvh-12rem)] max-w-4xl flex-col md:h-[calc(100dvh-7rem)]">
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Group chat</h1>
          <p className="text-muted">
            <span className="mr-1.5 inline-block size-2 rounded-full bg-emerald-400 align-middle" />
            {online} {online === 1 ? "person" : "people"} online
          </p>
        </div>
        <div className="flex -space-x-2">
          {buddies.slice(0, 6).map((b) => (
            <div key={b.key} className="rounded-full ring-2 ring-bg" title={b.name}>
              <Avatar name={b.name} url={b.avatar} emoji={b.emoji} accent={b.accent} size={32} />
            </div>
          ))}
        </div>
      </div>

      <div className="card mt-4 flex min-h-0 flex-1 flex-col overflow-hidden p-0">
        <div
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            stick.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
          }}
          className="min-h-0 flex-1 overflow-y-auto px-3 py-4 sm:px-5"
        >
          {!loading && msgs.length === 0 && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="floaty mx-auto w-fit"><Mascot size={72} mood="wow" /></div>
                <p className="mt-3 font-display text-xl font-bold">Say hi to the squad</p>
                <p className="text-muted">Messages here are only visible to your study group.</p>
              </div>
            </div>
          )}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const d = new Date(m.created_at);
            const newDay = !prev || new Date(prev.created_at).toDateString() !== d.toDateString();
            const grouped = !newDay && prev.user_id === m.user_id && d.getTime() - new Date(prev.created_at).getTime() < 5 * 60000;
            const mine = m.user_id === me;
            const who = members.get(m.user_id);
            const name = who?.display_name || "Friend";
            return (
              <div key={m.id}>
                {newDay && (
                  <div className="my-3 flex items-center gap-3 text-xs font-bold text-muted">
                    <span className="h-px flex-1 bg-line" />
                    {dayLabel(d)}
                    <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <div className={`group flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped ? "mt-0.5" : "mt-3"}`}>
                  <div className="w-8 shrink-0">
                    {!mine && !grouped && <Avatar name={name} url={who?.avatar_url} emoji={who?.avatar_emoji} accent={who?.accent} size={32} />}
                  </div>
                  <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                    {!mine && !grouped && <span className="mb-0.5 ml-1 text-xs font-bold text-muted">{name}</span>}
                    <div className="flex items-center gap-1.5">
                      {mine && (
                        <button onClick={() => remove(m.id)} className="rounded-full p-1 text-muted opacity-0 transition hover:text-red-500 focus:opacity-100 group-hover:opacity-100" aria-label="Delete message">
                          <Icon name="trash" size={15} />
                        </button>
                      )}
                      <div
                        title={d.toLocaleString()}
                        className={`whitespace-pre-wrap break-words rounded-3xl px-4 py-2 ${mine ? "rounded-br-lg bg-accent text-white" : "rounded-bl-lg bg-softer"}`}
                      >
                        <Linkified text={m.body} />
                      </div>
                    </div>
                    {!msgs[i + 1] || msgs[i + 1].user_id !== m.user_id || new Date(msgs[i + 1].created_at).getTime() - d.getTime() >= 5 * 60000 ? (
                      <span className="mx-1 mt-0.5 text-[11px] text-muted">{d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}</span>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {mentionQuery !== null && suggestions.length > 0 && (
          <div className="flex flex-wrap gap-1.5 border-t-[1.5px] border-line px-3 pt-2">
            {suggestions.map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => pickMention(m.display_name!.split(" ")[0])}
                className="flex items-center gap-1.5 rounded-full bg-softer py-1 pl-1 pr-3 text-sm font-bold hover:bg-soft"
              >
                <Avatar name={m.display_name!} url={m.avatar_url} emoji={m.avatar_emoji} accent={m.accent} size={22} />
                {m.display_name}
              </button>
            ))}
            {"everyone".startsWith(mentionQuery) && (
              <button type="button" onClick={() => pickMention("everyone")} className="rounded-full bg-softer px-3 py-1 text-sm font-bold hover:bg-soft">@everyone</button>
            )}
          </div>
        )}
        <form onSubmit={send} className="flex items-end gap-2 border-t-[1.5px] border-line p-3">
          <textarea
            ref={box}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder="Message the squad... (type @ to mention someone)"
            className="input max-h-32 min-h-11 flex-1 resize-none py-2.5"
          />
          <button className="btn btn-primary size-11 shrink-0 p-0" disabled={!text.trim() || sending} aria-label="Send">
            <Icon name="send" size={20} />
          </button>
        </form>
        {error && <p className="px-4 pb-3 text-sm font-semibold text-red-500">{error}</p>}
      </div>
    </div>
  );
}
