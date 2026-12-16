"use client";

import { getRoomId, useRooms } from "@/lib/room";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { CARD_META, CardView, type CardKind, type ChatCard, cleanCard } from "@/components/Share";
import { REACTIONS, REACTION_LABEL, Reaction, type ReactionId, STICKERS, STICKER_LABEL, Sticker, type StickerId, isReaction, isSticker } from "@/components/Stickers";
import { LoadingList } from "@/components/ui";
import { noteMemberIds, useMembers } from "@/lib/data";
import { useNow } from "@/lib/presence";
import { notifyChat } from "@/lib/push";
import { agoText, fullTime } from "@/lib/time";
import { READ_EVENT, chatReadBeforeOpen, noteChatRead } from "@/lib/unread";
import { supabase } from "@/lib/supabase";

type Message = { id: number; user_id: string; body: string; created_at: string; reply_to: number | null; card: ChatCard | null; edited_at: string | null; sticker: string | null; pending?: boolean };
type React_ = { message_id: number; user_id: string; reaction: ReactionId };
type Quote = Pick<Message, "id" | "user_id" | "body" | "card" | "sticker">;

const COLS = "id, user_id, body, created_at, reply_to, card, edited_at, sticker";
const LIMIT = 150;
const TYPING_MS = 4000;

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

const snippet = (m: Quote) =>
  m.body.trim() || (m.card ? `${CARD_META[m.card.kind]?.label ?? "Shared"}: ${m.card.title}` : isSticker(m.sticker) ? `Sticker: ${STICKER_LABEL[m.sticker]}` : "");

const same = (a: React_, b: React_) => a.message_id === b.message_id && a.user_id === b.user_id && a.reaction === b.reaction;

/** Whether b sits right under a from the same person (no name, no gap). */
function joins(a: Message | undefined, b: Message | undefined) {
  if (!a || !b || b.reply_to || a.user_id !== b.user_id) return false;
  const da = new Date(a.created_at);
  const db = new Date(b.created_at);
  return da.toDateString() === db.toDateString() && db.getTime() - da.getTime() < 5 * 60000;
}

const names = (list: string[]) => (list.length <= 2 ? list.join(" and ") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`);

export default function ChatPage() {
  const { roomId } = useRooms();
  // a fresh chat for each room
  return roomId ? <Chat key={roomId} roomId={roomId} /> : null;
}

function Chat({ roomId }: { roomId: string }) {
  const { session, buddies, name: myName } = useMe();
  const me = session.user.id;
  const members = useMembers();
  const [msgs, setMsgs] = useState<Message[]>([]);
  const [quotes, setQuotes] = useState<Map<number, Quote>>(new Map()); // replied-to messages older than the loaded ones
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [card, setCard] = useState<ChatCard | null>(null);
  const [picker, setPicker] = useState(false);
  const [selected, setSelected] = useState<number | null>(null); // tapped bubble on phones shows its actions
  const [flashId, setFlashId] = useState<number | null>(null);
  const [typing, setTyping] = useState<Map<string, number>>(new Map());
  const [readAt, setReadAt] = useState<Map<string, string>>(new Map());
  const [reactions, setReactions] = useState<React_[]>([]);
  const [reacting, setReacting] = useState<number | null>(null); // message whose reaction bar is open
  const [stickers, setStickers] = useState(false);
  const [lastRead, setLastRead] = useState<string | null>(null); // for the "New messages" line
  const [initialIds, setInitialIds] = useState<Set<number> | null>(null); // only newer messages pop in
  const [newCount, setNewCount] = useState(0);
  const [atBottom, setAtBottom] = useState(true);
  const list = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLTextAreaElement>(null);
  const stick = useRef(true);
  const live = useRef<ReturnType<typeof supabase.channel> | null>(null);
  const lastTyping = useRef(0);
  const [settled, setSettled] = useState<Set<number>>(new Set()); // my sent messages that already popped in as drafts

  useEffect(() => {
    let alive = true;
    supabase
      .from("messages")
      .select(COLS)
      .eq("room_id", roomId)
      .order("created_at", { ascending: false })
      .limit(LIMIT)
      .then(({ data }) => {
        if (!alive) return;
        const rows = ((data ?? []) as Message[]).reverse();
        setMsgs(rows);
        noteMemberIds(rows.map((m) => m.user_id));
        setInitialIds(new Set(rows.map((m) => m.id)));
        setLoading(false);
      });
    supabase
      .from("room_members")
      .select("user_id, chat_read_at")
      .eq("room_id", roomId)
      .then(({ data }) => {
        if (alive) setReadAt(new Map((data ?? []).filter((p) => p.chat_read_at).map((p) => [p.user_id as string, p.chat_read_at as string])));
      });
    const ch = supabase
      .channel(`chat-${Math.random().toString(36).slice(2)}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (p) => {
        const m = p.new as Message;
        noteMemberIds([m.user_id]);
        setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m].slice(-LIMIT * 2)));
        setTyping((t) => {
          if (!t.has(m.user_id)) return t;
          const n = new Map(t);
          n.delete(m.user_id);
          return n;
        });
      })
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "messages", filter: `room_id=eq.${roomId}` }, (p) => {
        const m = p.new as Message;
        setMsgs((cur) => cur.map((x) => (x.id === m.id ? { ...x, ...m } : x)));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "messages" }, (p) => {
        const id = (p.old as { id?: number }).id;
        setMsgs((cur) => cur.filter((x) => x.id !== id));
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "message_reactions" }, (p) => {
        const r = p.new as React_;
        setReactions((cur) => (cur.some((x) => same(x, r)) ? cur : [...cur, r]));
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "message_reactions" }, (p) => {
        const r = p.old as React_;
        setReactions((cur) => cur.filter((x) => !same(x, r)));
      })
      .subscribe();

    // "typing..." and "seen" travel over a light broadcast channel, nothing is stored for typing
    const lv = supabase
      .channel(`chat-live-${roomId}`)
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        const id = (payload as { id?: string }).id;
        if (id && id !== me) setTyping((t) => new Map(t).set(id, Date.now()));
      })
      .on("broadcast", { event: "stop" }, ({ payload }) => {
        const id = (payload as { id?: string }).id;
        if (id) setTyping((t) => { const n = new Map(t); n.delete(id); return n; });
      })
      .on("broadcast", { event: "seen" }, ({ payload }) => {
        const { id, at } = payload as { id?: string; at?: string };
        if (id && at) setReadAt((r) => new Map(r).set(id, at));
      })
      .subscribe();
    live.current = lv;
    return () => {
      alive = false;
      live.current = null;
      supabase.removeChannel(ch);
      supabase.removeChannel(lv);
    };
  }, [me, roomId]);

  useEffect(() => {
    const sync = () => setLastRead(chatReadBeforeOpen());
    sync();
    window.addEventListener(READ_EVENT, sync);
    return () => window.removeEventListener(READ_EVENT, sync);
  }, []);

  // forget typing friends who went quiet
  useEffect(() => {
    if (typing.size === 0) return;
    const id = setInterval(() => {
      setTyping((t) => {
        const now = Date.now();
        const n = new Map([...t].filter(([, at]) => now - at < TYPING_MS));
        return n.size === t.size ? t : n;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [typing.size]);

  // you've seen everything that's on screen: save it and tell the others
  const newest = msgs[msgs.length - 1];
  useEffect(() => {
    if (loading) return;
    const mark = () => {
      if (document.visibilityState !== "visible") return;
      const at = new Date().toISOString();
      setReadAt((r) => new Map(r).set(me, at));
      noteChatRead(at, roomId);
      supabase.from("room_members").update({ chat_read_at: at }).eq("room_id", roomId).eq("user_id", me).then(() => {});
      live.current?.send({ type: "broadcast", event: "seen", payload: { id: me, at } });
    };
    const t = setTimeout(mark, 600);
    document.addEventListener("visibilitychange", mark);
    return () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", mark);
    };
  }, [loading, newest?.id, me, roomId]);

  // reactions for the loaded messages
  useEffect(() => {
    if (loading || !msgs.length) return;
    supabase
      .from("message_reactions")
      .select("message_id, user_id, reaction")
      .gte("message_id", msgs[0].id)
      .then(({ data }) => {
        if (data) setReactions((data as React_[]).filter((r) => isReaction(r.reaction)));
      });
  }, [loading]); // eslint-disable-line react-hooks/exhaustive-deps

  async function toggleReaction(m: Message, r: ReactionId) {
    setReacting(null);
    setSelected(null);
    const mineR: React_ = { message_id: m.id, user_id: me, reaction: r };
    if (reactions.some((x) => same(x, mineR))) {
      setReactions((cur) => cur.filter((x) => !same(x, mineR)));
      const { error } = await supabase.from("message_reactions").delete().match({ message_id: m.id, user_id: me, reaction: r });
      if (error) setReactions((cur) => [...cur, mineR]);
    } else {
      setReactions((cur) => [...cur, mineR]);
      const { error } = await supabase.from("message_reactions").insert({ message_id: m.id, reaction: r });
      if (error && error.code !== "23505") setReactions((cur) => cur.filter((x) => !same(x, mineR)));
    }
  }

  async function sendSticker(id: StickerId) {
    setStickers(false);
    setError("");
    const row: Record<string, unknown> = { body: "", sticker: id };
    if (replyTo) row.reply_to = replyTo.id;
    const { data, error } = await supabase.from("messages").insert({ ...row, room_id: roomId }).select(COLS).single();
    if (error) return setError("Couldn't send the sticker. Try again.");
    setReplyTo(null);
    stick.current = true;
    const m = data as Message;
    notifyChat(m.id);
    setMsgs((cur) => (cur.some((x) => x.id === m.id) ? cur : [...cur, m]));
  }

  // tapping anywhere else closes the reaction bar and the sticker panel
  useEffect(() => {
    if (reacting === null && !stickers) return;
    const close = (e: PointerEvent) => {
      const t = e.target as Element;
      if (t.closest("[role=menu], [aria-label=React], [aria-label=Stickers]")) return;
      setReacting(null);
      setStickers(false);
    };
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [reacting, stickers]);

  // replies to messages older than the loaded ones
  useEffect(() => {
    const have = new Set(msgs.map((m) => m.id));
    const missing = [...new Set(msgs.map((m) => m.reply_to).filter((id): id is number => !!id && !have.has(id) && !quotes.has(id)))];
    if (!missing.length) return;
    supabase
      .from("messages")
      .select("id, user_id, body, card, sticker")
      .in("id", missing)
      .then(({ data }) => setQuotes((q) => { const n = new Map(q); for (const m of (data ?? []) as Quote[]) n.set(m.id, m); return n; }));
  }, [msgs, quotes]);

  // keep the newest message in view, unless you scrolled up to read
  const firstScroll = useRef(true);
  const seenCount = useRef(0);
  useEffect(() => {
    const el = list.current;
    if (!el || loading) return;
    if (firstScroll.current) {
      firstScroll.current = false;
      seenCount.current = msgs.length;
      const line = document.getElementById("new-messages");
      if (line) line.scrollIntoView({ block: "center" });
      else el.scrollTop = el.scrollHeight;
      return;
    }
    const added = msgs.slice(seenCount.current).filter((m) => m.user_id !== me).length;
    seenCount.current = msgs.length;
    if (stick.current) el.scrollTop = el.scrollHeight;
    else if (added > 0) setNewCount((n) => n + added);
  }, [msgs, typing.size, loading, me]);

  function toBottom() {
    const el = list.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
    stick.current = true;
    setNewCount(0);
  }

  // the message box grows with what you type
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = Math.min(el.scrollHeight + 3, 160) + "px";
  }, [text]);

  const reactionsByMsg = useMemo(() => {
    const out = new Map<number, Map<ReactionId, string[]>>();
    for (const r of reactions) {
      if (!isReaction(r.reaction)) continue;
      const m = out.get(r.message_id) ?? new Map<ReactionId, string[]>();
      m.set(r.reaction, [...(m.get(r.reaction) ?? []), r.user_id]);
      out.set(r.message_id, m);
    }
    for (const m of out.values()) {
      const sorted = [...m.entries()].sort((a, b) => REACTIONS.indexOf(a[0]) - REACTIONS.indexOf(b[0]));
      m.clear();
      sorted.forEach(([k, v]) => m.set(k, v));
    }
    return out;
  }, [reactions]);
  const myReactions = useMemo(() => new Set(reactions.filter((r) => r.user_id === me).map((r) => `${r.message_id}:${r.reaction}`)), [reactions, me]);
  const byId = useMemo(() => new Map(msgs.map((m) => [m.id, m])), [msgs]);
  const quoteOf = (id: number): Quote | undefined => byId.get(id) ?? quotes.get(id);
  const nameOf = (id: string) => (id === me ? "You" : members.get(id)?.display_name?.split(" ")[0] || "Friend");

  const mentionQuery = /(?:^|\s)@([\p{L}\p{N}_]*)$/u.exec(text)?.[1]?.toLowerCase() ?? null;
  const suggestions =
    mentionQuery === null
      ? []
      : [...members.values()].filter((m) => m.id !== me && m.display_name && m.display_name.toLowerCase().startsWith(mentionQuery)).slice(0, 5);
  function pickMention(name: string) {
    setText((t) => t.replace(/@([\p{L}\p{N}_]*)$/u, `@${name} `));
    box.current?.focus();
  }

  function onType(v: string) {
    setText(v);
    if (editing) return;
    const now = Date.now();
    if (v.trim() && now - lastTyping.current > 2000) {
      lastTyping.current = now;
      live.current?.send({ type: "broadcast", event: "typing", payload: { id: me, name: myName } });
    }
  }
  function stopTyping() {
    if (!lastTyping.current) return;
    lastTyping.current = 0;
    live.current?.send({ type: "broadcast", event: "stop", payload: { id: me } });
  }

  function startReply(m: Message) {
    setEditing(null);
    setReplyTo(m);
    setSelected(null);
    box.current?.focus();
  }
  function startEdit(m: Message) {
    setReplyTo(null);
    setCard(null);
    setEditing(m);
    setText(m.body);
    setSelected(null);
    setTimeout(() => box.current?.focus(), 0);
  }
  function cancelCompose() {
    if (editing) setText("");
    setEditing(null);
    setReplyTo(null);
  }

  const jumpTo = useCallback((id: number) => {
    const el = document.getElementById(`msg-${id}`);
    if (!el) return;
    el.scrollIntoView({ behavior: "smooth", block: "center" });
    setFlashId(id);
    setTimeout(() => setFlashId((f) => (f === id ? null : f)), 1600);
  }, []);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    const body = text.trim();
    if (sending) return;
    setError("");

    if (editing) {
      if (!body && !editing.card) return;
      if (body === editing.body.trim()) return cancelCompose();
      setSending(true);
      const { data, error } = await supabase.from("messages").update({ body: body.slice(0, 2000) }).eq("id", editing.id).select(COLS).single();
      setSending(false);
      if (error) return setError("Couldn't save the edit. Try again.");
      const m = data as Message;
      setMsgs((cur) => cur.map((x) => (x.id === m.id ? m : x)));
      setEditing(null);
      setText("");
      return;
    }

    if (!body && !card) return;
    const row: Record<string, unknown> = { body: body.slice(0, 2000) };
    if (replyTo) row.reply_to = replyTo.id;
    if (card) row.card = cleanCard(card);
    // show it right away, faded, until it's saved
    const tempId = -Date.now();
    const temp: Message = { id: tempId, user_id: me, body: body.slice(0, 2000), created_at: new Date().toISOString(), reply_to: replyTo?.id ?? null, card: card ? cleanCard(card) : null, edited_at: null, sticker: null, pending: true };
    const was = { text, replyTo, card };
    setMsgs((cur) => [...cur, temp]);
    setText("");
    setReplyTo(null);
    setCard(null);
    stopTyping();
    stick.current = true;
    const { data, error } = await supabase.from("messages").insert({ ...row, room_id: roomId }).select(COLS).single();
    if (error) {
      setMsgs((cur) => cur.filter((x) => x.id !== tempId));
      setText(was.text);
      setReplyTo(was.replyTo);
      setCard(was.card);
      return setError("Couldn't send. Check your connection and try again.");
    }
    const m = data as Message;
    setSettled((st) => new Set(st).add(m.id));
    notifyChat(m.id);
    setMsgs((cur) => {
      const rest = cur.filter((x) => x.id !== tempId);
      return rest.some((x) => x.id === m.id) ? rest : [...rest, m];
    });
  }

  async function remove(id: number) {
    if (!confirm("Delete this message?")) return;
    const { error } = await supabase.from("messages").delete().eq("id", id);
    if (!error) setMsgs((cur) => cur.filter((x) => x.id !== id));
    setSelected(null);
  }

  const online = buddies.length;
  // first message from someone else that arrived after you last read the chat
  const firstNewId = lastRead ? msgs.find((m) => m.user_id !== me && m.id > 0 && new Date(m.created_at).getTime() > new Date(lastRead).getTime())?.id : undefined;
  const typers = [...typing.keys()].map(nameOf);

  // "Seen by" under the newest message
  const seenBy = newest
    ? [...readAt.entries()]
        .filter(([id, at]) => id !== me && id !== newest.user_id && members.has(id) && new Date(at).getTime() >= new Date(newest.created_at).getTime())
        .map(([id]) => id)
    : [];
  const everyoneElse = [...members.keys()].filter((id) => id !== me && id !== newest?.user_id).length;

  return (
    <div className="mx-auto flex h-[calc(100dvh-12rem)] max-w-6xl flex-col md:h-[calc(100dvh-7rem)]">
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

      <div className="mt-4 grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_16rem]">
      <div className="card flex min-h-0 flex-col overflow-hidden p-0">
        <div className="chat-wallpaper relative min-h-0 flex-1">
        <div
          ref={list}
          onScroll={(e) => {
            const el = e.currentTarget;
            const bottom = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
            stick.current = bottom;
            if (bottom !== atBottom) setAtBottom(bottom);
            if (bottom && newCount) setNewCount(0);
          }}
          className="absolute inset-0 overflow-y-auto px-3 py-4 sm:px-5"
          tabIndex={0}
          role="region"
          aria-label="Messages"
        >
          <div className="flex min-h-full flex-col justify-end">
          {loading && <div className="pb-2"><LoadingList rows={6} bubbles /></div>}
          {!loading && msgs.length === 0 && (
            <div className="grid h-full place-items-center text-center">
              <div>
                <div className="floaty mx-auto w-fit"><Mascot size={72} mood="wow" /></div>
                <p className="mt-3 font-display text-xl font-bold">Say hi to the room</p>
                <p className="text-muted">Messages here are only visible to your study group.</p>
              </div>
            </div>
          )}
          {msgs.map((m, i) => {
            const prev = msgs[i - 1];
            const d = new Date(m.created_at);
            const newDay = !prev || new Date(prev.created_at).toDateString() !== d.toDateString();
            const grouped = joins(prev, m);
            const mine = m.user_id === me;
            const who = members.get(m.user_id);
            const name = who?.display_name || "Friend";
            const q = m.reply_to ? quoteOf(m.reply_to) : null;
            const showActions = selected === m.id;
            const lastOfRun = !joins(m, msgs[i + 1]);
            const time = d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
            const pop = !!initialIds && !initialIds.has(m.id) && !settled.has(m.id);
            return (
              <div key={m.id} id={`msg-${m.id}`} className={`${pop ? "pop-in" : ""} ${m.pending ? "opacity-60" : ""}`}>
                {m.id === firstNewId && (
                  <div id="new-messages" className="my-3 flex items-center gap-3 text-xs font-bold text-accent-ink">
                    <span className="h-px flex-1 bg-accent/50" />
                    New messages
                    <span className="h-px flex-1 bg-accent/50" />
                  </div>
                )}
                {newDay && (
                  <div className="my-3 flex items-center gap-3 text-xs font-bold text-muted">
                    <span className="h-px flex-1 bg-line" />
                    {dayLabel(d)}
                    <span className="h-px flex-1 bg-line" />
                  </div>
                )}
                <div className={`group flex items-end gap-2 ${mine ? "flex-row-reverse" : ""} ${grouped ? "mt-0.5" : "mt-3"}`}>
                  <div className="w-8 shrink-0">
                    {!mine && lastOfRun && <Avatar name={name} url={who?.avatar_url} emoji={who?.avatar_emoji} accent={who?.accent} size={32} />}
                  </div>
                  <div className={`flex max-w-[78%] flex-col ${mine ? "items-end" : "items-start"}`}>
                    {!mine && !grouped && <span className="mb-0.5 ml-1 text-xs font-bold text-muted">{name}</span>}
                    {m.reply_to && (
                      <button
                        type="button"
                        onClick={() => jumpTo(m.reply_to!)}
                        className={`mb-0.5 flex max-w-full items-center gap-1.5 rounded-2xl border-l-[3px] border-accent bg-softer/70 px-3 py-1 text-left text-xs text-muted hover:bg-soft ${mine ? "mr-1" : "ml-1"}`}
                      >
                        <Icon name="reply" size={12} className="shrink-0" />
                        <span className="min-w-0 truncate">
                          {q ? <><b className="text-ink">{nameOf(q.user_id)}</b>: {snippet(q)}</> : "Original message was deleted"}
                        </span>
                      </button>
                    )}
                    <div className={`relative flex max-w-full items-center gap-1 ${mine ? "flex-row-reverse" : ""}`}>
                      {isSticker(m.sticker) ? (
                        <div
                          title={d.toLocaleString()}
                          onClick={() => setSelected((s) => (s === m.id ? null : m.id))}
                          className={`rounded-3xl p-1 transition-shadow ${flashId === m.id ? "ring-4 ring-accent/40" : ""}`}
                        >
                          <Sticker id={m.sticker} size={112} />
                        </div>
                      ) : (
                        <div
                          title={d.toLocaleString()}
                          onClick={() => setSelected((s) => (s === m.id ? null : m.id))}
                          onDoubleClick={() => toggleReaction(m, "heart")}
                          className={`min-w-0 whitespace-pre-wrap break-words rounded-3xl px-4 py-2 transition-shadow ${mine ? "rounded-br-lg bg-accent text-on-accent" : "rounded-bl-lg bg-softer"} ${
                            flashId === m.id ? "ring-4 ring-accent/40" : ""
                          } ${m.card ? "space-y-1.5 px-2 py-2" : ""}`}
                        >
                          {m.card && <CardView card={m.card} mine={mine} />}
                          {m.body.trim() && <div className={m.card ? "px-2 pb-0.5" : ""}><Linkified text={m.body} /></div>}
                        </div>
                      )}
                      <div className={`shrink-0 items-center ${m.pending ? "hidden" : showActions || reacting === m.id ? "flex" : "hidden group-hover:flex"} ${mine ? "flex-row-reverse" : ""}`}>
                        <span className="px-1 text-[11px] font-semibold text-muted" title={d.toLocaleString()}>{time}</span>
                        <button onClick={() => setReacting((r) => (r === m.id ? null : m.id))} className="rounded-full p-1.5 text-muted hover:bg-softer hover:text-ink" aria-label="React" title="React">
                          <Icon name="smile" size={15} />
                        </button>
                        <button onClick={() => startReply(m)} className="rounded-full p-1.5 text-muted hover:bg-softer hover:text-ink" aria-label="Reply" title="Reply">
                          <Icon name="reply" size={15} />
                        </button>
                        {mine && (
                          <>
                            {!m.sticker && (
                              <button onClick={() => startEdit(m)} className="rounded-full p-1.5 text-muted hover:bg-softer hover:text-ink" aria-label="Edit message" title="Edit">
                                <Icon name="edit" size={15} />
                              </button>
                            )}
                            <button onClick={() => remove(m.id)} className="rounded-full p-1.5 text-muted hover:bg-softer hover:text-red-500" aria-label="Delete message" title="Delete">
                              <Icon name="trash" size={15} />
                            </button>
                          </>
                        )}
                      </div>
                      {reacting === m.id && (
                        <div
                          role="menu"
                          aria-label="Pick a reaction"
                          className={`card absolute bottom-full z-20 mb-1 flex gap-0.5 rounded-full p-1.5 shadow-xl ${mine ? "right-0" : "left-0"}`}
                        >
                          {REACTIONS.map((r) => (
                            <button
                              key={r}
                              role="menuitem"
                              onClick={() => toggleReaction(m, r)}
                              title={REACTION_LABEL[r]}
                              aria-label={REACTION_LABEL[r]}
                              className={`grid size-8 place-items-center rounded-full transition hover:-translate-y-1 sm:size-10 hover:scale-110 hover:bg-softer ${myReactions.has(`${m.id}:${r}`) ? "bg-soft" : ""}`}
                            >
                              <Reaction id={r} size={26} />
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    {reactionsByMsg.get(m.id) && (
                      <div className={`-mt-1.5 flex flex-wrap gap-1 ${mine ? "mr-2 justify-end" : "ml-2"}`}>
                        {[...reactionsByMsg.get(m.id)!.entries()].map(([r, users]) => {
                          const minePicked = users.includes(me);
                          return (
                            <button
                              key={r}
                              onClick={() => toggleReaction(m, r)}
                              title={`${REACTION_LABEL[r]}: ${names(users.map(nameOf))}`}
                              data-testid="reaction-chip"
                              className={`flex items-center gap-1 rounded-full border-[1.5px] py-0.5 pl-1 pr-2 text-xs font-bold shadow-sm ${minePicked ? "border-accent bg-soft text-accent-ink" : "border-line bg-surface text-muted"}`}
                            >
                              <Reaction id={r} size={18} />
                              {users.length}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {(m === newest || m.edited_at || m.pending) && (
                      <span className="mx-1 mt-0.5 text-[11px] text-muted">
                        {m.pending ? "Sending..." : m === newest && time}
                        {!m.pending && m === newest && m.edited_at && " · "}
                        {m.edited_at && <span title={`Edited ${new Date(m.edited_at).toLocaleString()}`}>edited</span>}
                      </span>
                    )}
                    {m === newest && !m.pending && (seenBy.length > 0 || mine) && (
                      <div className={`mx-1 mt-1 flex items-center gap-1.5 text-[11px] font-semibold text-muted ${mine ? "flex-row-reverse" : ""}`} data-testid="seen-by">
                        {seenBy.length > 0 ? (
                          <>
                            <div className="flex -space-x-1.5">
                              {seenBy.slice(0, 5).map((id) => {
                                const p = members.get(id);
                                return (
                                  <div key={id} className="rounded-full ring-2 ring-surface" title={p?.display_name || "Friend"}>
                                    <Avatar name={p?.display_name || "?"} url={p?.avatar_url} emoji={p?.avatar_emoji} accent={p?.accent} size={16} />
                                  </div>
                                );
                              })}
                            </div>
                            <span>{seenBy.length >= everyoneElse && everyoneElse > 1 ? "Seen by everyone" : `Seen by ${names(seenBy.map(nameOf))}`}</span>
                          </>
                        ) : (
                          <span>Sent</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          {typers.length > 0 && (
            <div className="mt-3 flex items-center gap-2 pl-10 text-sm font-semibold text-muted" data-testid="typing">
              <span className="flex gap-0.5 rounded-full bg-softer px-3 py-2.5">
                <span className="size-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.3s]" />
                <span className="size-1.5 animate-bounce rounded-full bg-muted [animation-delay:-0.15s]" />
                <span className="size-1.5 animate-bounce rounded-full bg-muted" />
              </span>
              {typers.length > 3 ? "Several people are typing..." : `${names(typers)} ${typers.length === 1 ? "is" : "are"} typing...`}
            </div>
          )}
          </div>
        </div>
        {!atBottom && (
          <button
            type="button"
            onClick={toBottom}
            className="pop-in absolute bottom-3 right-3 flex items-center gap-1.5 rounded-full bg-accent px-3 py-2 text-sm font-bold text-on-accent shadow-lg hover:brightness-105"
            aria-label="Jump to the latest message"
          >
            {newCount > 0 && <span>{newCount} new</span>}
            <Icon name="chevRight" size={16} className="rotate-90" />
          </button>
        )}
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

        {(replyTo || editing || card) && (
          <div className="space-y-2 border-t-[1.5px] border-line px-3 pt-2">
            {(replyTo || editing) && (
              <div className="flex items-center gap-2 rounded-2xl bg-softer px-3 py-2 text-sm">
                <Icon name={editing ? "edit" : "reply"} size={16} className="shrink-0 text-accent-ink" />
                <span className="min-w-0 flex-1 truncate">
                  {editing ? (
                    <b>Editing your message</b>
                  ) : (
                    <>
                      Replying to <b>{nameOf(replyTo!.user_id)}</b>: <span className="text-muted">{snippet(replyTo!)}</span>
                    </>
                  )}
                </span>
                <button type="button" onClick={cancelCompose} className="grid size-7 place-items-center rounded-full text-muted hover:bg-soft" aria-label={editing ? "Cancel edit" : "Cancel reply"}>
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
            {card && (
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1"><CardView card={card} compact /></div>
                <button type="button" onClick={() => setCard(null)} className="grid size-7 place-items-center rounded-full text-muted hover:bg-soft" aria-label="Remove shared item">
                  <Icon name="close" size={14} />
                </button>
              </div>
            )}
          </div>
        )}

        <form onSubmit={send} className="relative flex items-end gap-2 border-t-[1.5px] border-line p-3">
          {!editing && (
            <button
              type="button"
              onClick={() => {
                setPicker((p) => !p);
                setStickers(false);
              }}
              aria-label="Share notes, decks, quizzes or events"
              title="Share notes, decks, quizzes or events"
              aria-expanded={picker}
              className={`grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] transition ${picker ? "border-accent bg-softer text-accent-ink" : "border-line text-muted hover:bg-softer"}`}
            >
              <Icon name={picker ? "close" : "plus"} size={20} />
            </button>
          )}
          {!editing && (
            <button
              type="button"
              onClick={() => {
                setStickers((v) => !v);
                setPicker(false);
              }}
              aria-label="Stickers"
              title="Mochi stickers"
              aria-expanded={stickers}
              className={`grid size-11 shrink-0 place-items-center rounded-full border-[1.5px] transition ${stickers ? "border-accent bg-softer text-accent-ink" : "border-line text-muted hover:bg-softer"}`}
            >
              <Icon name={stickers ? "close" : "sticker"} size={20} />
            </button>
          )}
          {stickers && (
            <div role="dialog" aria-label="Stickers" className="card absolute bottom-full left-3 right-3 z-20 mb-2 p-3 shadow-xl sm:right-auto sm:w-[26rem]" onKeyDown={(e) => e.key === "Escape" && setStickers(false)}>
              <p className="px-1 pb-2 text-sm font-bold text-muted">Mochi stickers{replyTo ? ` · replying to ${nameOf(replyTo.user_id)}` : ""}</p>
              <div className="grid grid-cols-4 gap-1">
                {STICKERS.map((id) => (
                  <button key={id} type="button" onClick={() => sendSticker(id)} title={STICKER_LABEL[id]} className="flex flex-col items-center gap-1 rounded-2xl p-1.5 transition hover:-translate-y-0.5 hover:bg-softer">
                    <Sticker id={id} size={64} label={false} />
                    <span className="text-center text-[11px] font-bold leading-tight text-accent-ink">{STICKER_LABEL[id]}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {picker && (
            <SharePicker
              onPick={(c) => {
                setCard(c);
                setPicker(false);
                box.current?.focus();
              }}
              onClose={() => setPicker(false)}
            />
          )}
          <textarea
            ref={box}
            value={text}
            onChange={(e) => onType(e.target.value)}
            onBlur={stopTyping}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send();
              } else if (e.key === "Escape" && (editing || replyTo)) {
                e.preventDefault();
                cancelCompose();
              } else if (e.key === "ArrowUp" && !text && !editing) {
                const last = [...msgs].reverse().find((x) => x.user_id === me);
                if (last) {
                  e.preventDefault();
                  startEdit(last);
                }
              }
            }}
            rows={1}
            maxLength={2000}
            placeholder={editing ? "Edit your message" : card ? "Add a message (optional)" : "Say something"}
            className="input max-h-32 min-h-11 flex-1 resize-none py-2.5"
          />
          <button className="btn btn-primary size-11 shrink-0 p-0" disabled={(!text.trim() && !card && !editing?.card) || sending} aria-label={editing ? "Save edit" : "Send"}>
            <Icon name={editing ? "check" : "send"} size={20} />
          </button>
        </form>
        {error && <p className="px-4 pb-3 text-sm font-semibold text-red-500">{error}</p>}
      </div>
      <SquadPanel msgs={msgs} />
      </div>
    </div>
  );
}

/** Desktop side panel: who's here and what's been shared. */
function SquadPanel({ msgs }: { msgs: Message[] }) {
  const { session, buddies } = useMe();
  const members = useMembers();
  const now = useNow();
  const live = new Map(buddies.map((b) => [b.key, b]));
  const people = [...members.values()].sort((a, b) => {
    const rank = (id: string) => (id === session.user.id ? 0 : live.get(id)?.status === "studying" ? 1 : live.has(id) ? 2 : 3);
    // offline friends: most recently seen first
    return rank(a.id) - rank(b.id) || (rank(a.id) === 3 ? (b.last_seen ?? "").localeCompare(a.last_seen ?? "") : 0) || (a.display_name ?? "").localeCompare(b.display_name ?? "");
  });
  // Newest first, each item once even if it was shared more than once.
  const seenCards = new Set<string>();
  const shared = msgs
    .filter((m) => m.card && m.id > 0)
    .reverse()
    .filter((m) => {
      const k = `${m.card!.kind}:${m.card!.id}`;
      if (seenCards.has(k)) return false;
      seenCards.add(k);
      return true;
    })
    .slice(0, 6);
  return (
    <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto lg:flex" aria-label="Room">
      <div className="card p-4">
        <p className="font-display text-lg font-bold">People</p>
        <ul className="mt-3 space-y-3">
          {people.map((p) => {
            const b = live.get(p.id) ?? (p.id === session.user.id ? { status: "online" as const, subject: "" } : undefined);
            const status = !b ? (p.last_seen ? `Last seen ${agoText(p.last_seen, now)}` : "Offline") : b.status === "studying" ? b.subject || "Studying" : b.status === "break" ? "On a break" : b.status === "idle" ? "Sleeping" : "Online";
            return (
              <li key={p.id} className="flex items-center gap-3">
                <div className="relative">
                  <Avatar name={p.display_name || "?"} url={p.avatar_url} emoji={p.avatar_emoji} accent={p.accent} size={34} />
                  <span
                    className={`absolute -bottom-0.5 -right-0.5 size-3 rounded-full ring-2 ring-surface ${
                      !b ? "bg-line" : b.status === "studying" ? "bg-accent" : b.status === "break" ? "bg-amber-400" : b.status === "idle" ? "bg-soft" : "bg-emerald-400"
                    }`}
                  />
                </div>
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold">{p.display_name || "Friend"}{p.id === session.user.id && <span className="font-semibold text-muted"> (you)</span>}</p>
                  <p title={!b && p.last_seen ? fullTime(p.last_seen) : undefined} className={`flex items-center gap-1 truncate text-xs ${b?.status === "studying" ? "font-semibold text-accent-ink" : "text-muted"}`}>
                    {b?.status === "studying" && <Icon name="book" size={12} />}
                    {b?.status === "break" && <Icon name="coffee" size={12} />}
                    {status}
                  </p>
                </div>
              </li>
            );
          })}
        </ul>
      </div>
      <div className="card p-4">
        <p className="font-display text-lg font-bold">Shared here</p>
        {shared.length === 0 ? (
          <p className="mt-2 text-sm text-muted">Notes, decks, quizzes and events shared in chat show up here. Use the + button to share one.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {shared.map((m) => <CardView key={m.id} card={m.card!} compact />)}
          </div>
        )}
      </div>
    </aside>
  );
}

type Pickable = ChatCard & { when: string };

const TABS: { kind: CardKind; label: string }[] = [
  { kind: "note", label: "Notes" },
  { kind: "deck", label: "Decks" },
  { kind: "quiz", label: "Quizzes" },
  { kind: "event", label: "Events" },
];

/** Pop-up above the message box for choosing something to share. */
function SharePicker({ onPick, onClose }: { onPick: (c: ChatCard) => void; onClose: () => void }) {
  const [tab, setTab] = useState<CardKind>("note");
  const [items, setItems] = useState<Partial<Record<CardKind, Pickable[]>>>({});
  const [q, setQ] = useState("");

  useEffect(() => {
    if (items[tab]) return;
    let alive = true;
    (async () => {
      let rows: Pickable[] = [];
      if (tab === "note") {
        const { data } = await supabase.from("notes").select("id, title, subject, updated_at").eq("room_id", getRoomId()!).order("updated_at", { ascending: false }).limit(100);
        rows = (data ?? []).map((n) => ({ kind: "note", id: n.id, title: n.title, sub: n.subject ?? undefined, when: n.updated_at }));
      } else if (tab === "deck") {
        const { data } = await supabase.from("decks").select("id, title, subject, created_at, cards(count)").eq("room_id", getRoomId()!).order("created_at", { ascending: false }).limit(100);
        rows = (data ?? []).map((d) => {
          const n = (d.cards as unknown as { count: number }[])[0]?.count ?? 0;
          return { kind: "deck", id: d.id, title: d.title, sub: [d.subject, `${n} card${n === 1 ? "" : "s"}`].filter(Boolean).join(" · "), when: d.created_at };
        });
      } else if (tab === "quiz") {
        const { data } = await supabase.from("quizzes").select("id, title, subject, created_at, questions(count)").eq("room_id", getRoomId()!).order("created_at", { ascending: false }).limit(100);
        rows = (data ?? []).map((z) => {
          const n = (z.questions as unknown as { count: number }[])[0]?.count ?? 0;
          return { kind: "quiz", id: z.id, title: z.title, sub: [z.subject, `${n} question${n === 1 ? "" : "s"}`].filter(Boolean).join(" · "), when: z.created_at };
        });
      } else {
        const from = new Date();
        from.setDate(from.getDate() - 7);
        const { data } = await supabase.from("events").select("id, title, kind, starts_at").eq("room_id", getRoomId()!).gte("starts_at", from.toISOString()).order("starts_at").limit(100);
        rows = (data ?? []).map((e) => {
          const d = new Date(e.starts_at);
          return {
            kind: "event",
            id: e.id,
            title: e.title,
            sub: `${d.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}, ${d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })}`,
            when: e.starts_at,
          };
        });
      }
      if (alive) setItems((cur) => ({ ...cur, [tab]: rows }));
    })();
    return () => {
      alive = false;
    };
  }, [tab, items]);

  const t = q.trim().toLowerCase();
  const rows = (items[tab] ?? []).filter((r) => !t || r.title.toLowerCase().includes(t) || (r.sub ?? "").toLowerCase().includes(t));

  return (
    <div
      className="card absolute bottom-full left-3 right-3 z-20 mb-2 flex max-h-[min(24rem,60vh)] flex-col p-3 shadow-xl sm:right-auto sm:w-96"
      role="dialog"
      aria-label="Share to chat"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
    >
      <div className="flex gap-1">
        {TABS.map((x) => (
          <button
            key={x.kind}
            type="button"
            onClick={() => setTab(x.kind)}
            className={`flex-1 rounded-full px-2 py-1.5 text-sm font-bold ${tab === x.kind ? "bg-accent text-on-accent" : "bg-softer text-accent-ink hover:bg-soft"}`}
          >
            {x.label}
          </button>
        ))}
      </div>
      <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${TABS.find((x) => x.kind === tab)!.label.toLowerCase()}`} className="input mt-2 py-2 text-sm" />
      <div className="mt-2 min-h-0 flex-1 overflow-y-auto">
        {!items[tab] ? (
          <p className="p-4 text-center text-sm text-muted">Loading...</p>
        ) : rows.length === 0 ? (
          <p className="p-4 text-center text-sm text-muted">{t ? "Nothing matches that." : "Nothing here yet."}</p>
        ) : (
          rows.map((r) => (
            <button
              key={r.id}
              type="button"
              onClick={() => onPick({ kind: r.kind, id: r.id, title: r.title, sub: r.sub })}
              className="flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-softer"
            >
              <span className={`grid size-9 shrink-0 place-items-center rounded-xl text-accent-ink ${CARD_META[r.kind].tone}`}><Icon name={CARD_META[r.kind].icon} size={18} /></span>
              <span className="min-w-0">
                <span className="block truncate text-sm font-bold">{r.title}</span>
                {r.sub && <span className="block truncate text-xs text-muted">{r.sub}</span>}
              </span>
            </button>
          ))
        )}
      </div>
    </div>
  );
}
