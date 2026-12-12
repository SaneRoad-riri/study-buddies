"use client";

import { useEffect, useState } from "react";
import { supabase } from "./supabase";

/** Number of chat messages from others since you last opened the chat. */
export function useUnread(userId: string | undefined, member: boolean, path: string) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId || !member) return;
    let live = true;
    (async () => {
      const { data: p } = await supabase.from("profiles").select("chat_read_at").eq("id", userId).single();
      if (!p?.chat_read_at || !live) return;
      const { count: n } = await supabase
        .from("messages")
        .select("id", { count: "exact", head: true })
        .gt("created_at", p.chat_read_at)
        .neq("user_id", userId);
      if (live && window.location.pathname !== "/chat") setCount(n ?? 0);
    })();
    const ch = supabase
      .channel("unread-chat")
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, (e) => {
        if ((e.new as { user_id: string }).user_id !== userId && window.location.pathname !== "/chat") setCount((c) => c + 1);
      })
      .subscribe();
    return () => {
      live = false;
      supabase.removeChannel(ch);
    };
  }, [userId, member]);

  // opening the chat marks everything read (and again when you leave it)
  useEffect(() => {
    if (path !== "/chat" || !userId) return;
    const mark = () => supabase.from("profiles").update({ chat_read_at: new Date().toISOString() }).eq("id", userId).then(() => {});
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCount(0);
    mark();
    return () => {
      mark();
    };
  }, [path, userId]);

  // "(3) Study Buddies" in the tab, except on the timer which shows its countdown
  useEffect(() => {
    if (path === "/timer") return;
    document.title = count > 0 ? `(${count > 99 ? "99+" : count}) Study Buddies` : "Study Buddies";
  }, [count, path]);

  return count;
}
