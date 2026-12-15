"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

// When you last had this room's chat open, as it was right before you opened it this time.
// The chat uses it to draw the "New messages" line. Each room keeps its own marker (room_members.chat_read_at).
let lastMarked: { room: string; at: string | null } | undefined; // undefined = not loaded yet
let readBeforeOpen: string | null = null;
export const READ_EVENT = "sb-chat-read-before";
export const chatReadBeforeOpen = () => readBeforeOpen;
export function noteChatRead(at: string, room: string) {
  lastMarked = { room, at };
}

async function readMarker(userId: string, room: string) {
  const { data } = await supabase.from("room_members").select("chat_read_at").eq("room_id", room).eq("user_id", userId).maybeSingle();
  return (data?.chat_read_at as string | null) ?? null;
}

/** Number of chat messages from others in the current room since you last opened its chat. */
export function useUnread(userId: string | undefined, room: string | null, path: string) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId || !room) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCount(0);
    (async () => {
      const at = await readMarker(userId, room);
      if (!lastMarked || lastMarked.room !== room) lastMarked = { room, at };
      if (!live) return;
      let q = supabase.from("messages").select("id", { count: "exact", head: true }).eq("room_id", room).neq("user_id", userId);
      if (at) q = q.gt("created_at", at);
      const { count: n } = await q;
      if (live && window.location.pathname !== "/chat") setCount(Math.min(n ?? 0, 999));
    })();
    const ch = supabase
      .channel(`unread-chat-${room}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `room_id=eq.${room}` }, (e) => {
        if ((e.new as { user_id: string }).user_id !== userId && window.location.pathname !== "/chat") setCount((c) => c + 1);
      })
      .subscribe();
    return () => {
      live = false;
      supabase.removeChannel(ch);
    };
  }, [userId, room]);

  // opening the chat marks everything read (and again when you leave it)
  useEffect(() => {
    if (path !== "/chat" || !userId || !room) return;
    const mark = () => {
      const at = new Date().toISOString();
      lastMarked = { room, at };
      supabase.from("room_members").update({ chat_read_at: at }).eq("room_id", room).eq("user_id", userId).then(() => {});
    };
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCount(0);
    let gone = false;
    (async () => {
      if (!lastMarked || lastMarked.room !== room) lastMarked = { room, at: await readMarker(userId, room) };
      if (gone) return;
      readBeforeOpen = lastMarked.at;
      window.dispatchEvent(new Event(READ_EVENT));
      mark();
    })();
    return () => {
      gone = true;
      mark();
    };
  }, [path, userId, room]);

  // "(3) Study Buddies" in the tab, except on the timer which shows its countdown
  useEffect(() => {
    if (path === "/timer") return;
    document.title = count > 0 ? `(${count > 99 ? "99+" : count}) Study Buddies` : "Study Buddies";
  }, [count, path]);

  return count;
}
