"use client";

// Sharing notes, decks, quizzes and events into the group chat as little cards.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { notifyChat } from "@/lib/push";
import { supabase } from "@/lib/supabase";

export type CardKind = "note" | "deck" | "quiz" | "event";
export type ChatCard = { kind: CardKind; id: number; title: string; sub?: string };

export const CARD_META: Record<CardKind, { icon: IconName; label: string; page: string; action: string }> = {
  note: { icon: "notes", label: "Note", page: "/notes", action: "Read" },
  deck: { icon: "cards", label: "Flashcards", page: "/flashcards", action: "Study" },
  quiz: { icon: "quiz", label: "Quiz", page: "/quizzes", action: "Take it" },
  event: { icon: "calendar", label: "Event", page: "/schedule", action: "View" },
};

export const cardHref = (c: ChatCard) => `${CARD_META[c.kind].page}?open=${c.id}`;

export function cleanCard(c: ChatCard): ChatCard {
  return { kind: c.kind, id: c.id, title: c.title.slice(0, 200) || "Untitled", ...(c.sub ? { sub: c.sub.slice(0, 200) } : {}) };
}

/** Posts a card (plus an optional message) to the group chat. */
export async function shareToChat(card: ChatCard, text = "") {
  const { data, error } = await supabase
    .from("messages")
    .insert({ body: text.trim().slice(0, 2000), card: cleanCard(card) })
    .select("id")
    .single();
  if (error) throw new Error("Couldn't share it. Check your connection and try again.");
  notifyChat(data.id);
}

/** The card as it looks inside a chat bubble or a preview. */
export function CardView({ card, mine = false, compact = false }: { card: ChatCard; mine?: boolean; compact?: boolean }) {
  const m = CARD_META[card.kind] ?? CARD_META.note;
  return (
    <Link
      href={cardHref(card)}
      className={`flex min-w-0 items-center gap-3 rounded-2xl border-[1.5px] p-2.5 pr-4 text-left transition hover:-translate-y-0.5 ${
        mine ? "border-white/30 bg-white/15 text-white hover:bg-white/25" : "border-line bg-surface text-ink hover:border-accent"
      } ${compact ? "" : "sm:min-w-64"}`}
    >
      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${mine ? "bg-white/20" : "bg-softer text-accent-ink"}`}>
        <Icon name={m.icon} size={20} />
      </span>
      <span className="min-w-0 flex-1">
        <span className={`block text-[11px] font-bold uppercase tracking-wider ${mine ? "text-white/80" : "text-muted"}`}>{m.label}</span>
        <span className="block truncate font-bold">{card.title}</span>
        {card.sub && <span className={`block truncate text-xs ${mine ? "text-white/80" : "text-muted"}`}>{card.sub}</span>}
      </span>
      {!compact && <span className={`shrink-0 text-xs font-bold ${mine ? "text-white" : "text-accent-ink"}`}>{m.action}</span>}
    </Link>
  );
}

/** "Share to chat" button with a small pop-up to add a message. */
export function ShareButton({ card, up = false, small = false, className = "" }: { card: ChatCard; up?: boolean; small?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent">("");
  const [error, setError] = useState("");

  async function send() {
    setState("sending");
    setError("");
    try {
      await shareToChat(card, text);
      setState("sent");
      setText("");
    } catch (e) {
      setError((e as Error).message);
      setState("");
    }
  }

  return (
    <div className={`relative inline-block ${className}`} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setState("");
          setError("");
        }}
        aria-expanded={open}
        className={small ? "inline-flex items-center gap-1 text-xs font-bold text-muted underline hover:text-ink" : "btn btn-ghost py-2"}
      >
        <Icon name="share" size={small ? 14 : 16} /> {small ? "Share" : "Share to chat"}
      </button>
      {open && (
        <div
          className={`card absolute right-0 z-30 w-[min(20rem,80vw)] p-3 text-left shadow-xl ${up ? "bottom-full mb-2" : "top-full mt-2"} ${small ? "left-0 right-auto" : ""}`}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.stopPropagation();
              setOpen(false);
            }
          }}
        >
          {state === "sent" ? (
            <div className="text-sm">
              <p className="flex items-center gap-2 font-bold"><Icon name="check" size={16} className="text-accent" /> Shared with the squad</p>
              <div className="mt-3 flex justify-end gap-2">
                <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost py-1.5 text-sm">Close</button>
                <Link href="/chat" className="btn btn-primary py-1.5 text-sm">Open chat</Link>
              </div>
            </div>
          ) : (
            <>
              <CardView card={card} compact />
              <textarea
                autoFocus
                value={text}
                onChange={(e) => setText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
                    e.preventDefault();
                    send();
                  }
                }}
                rows={2}
                maxLength={2000}
                placeholder="Add a message (optional)"
                className="input mt-2 resize-none py-2 text-sm"
              />
              {error && <p className="mt-1 text-xs font-semibold text-red-500">{error}</p>}
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" onClick={() => setOpen(false)} className="btn btn-ghost py-1.5 text-sm">Cancel</button>
                <button type="button" onClick={send} disabled={state === "sending"} className="btn btn-primary py-1.5 text-sm">
                  <Icon name="send" size={15} /> {state === "sending" ? "Sending..." : "Send to chat"}
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Opens the item named in "?open=123" (from a card in the chat) once the page's data is ready,
 * then removes it from the address bar.
 */
export function useOpenParam(ready: boolean, open: (id: number) => void) {
  const path = usePathname();
  useEffect(() => {
    if (!ready) return;
    const p = new URLSearchParams(window.location.search);
    const id = Number(p.get("open"));
    if (!id) return;
    p.delete("open");
    const rest = p.toString();
    window.history.replaceState(window.history.state, "", window.location.pathname + (rest ? "?" + rest : ""));
    open(id);
  }, [ready, path, open]);
}
