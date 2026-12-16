"use client";

// Sharing notes, decks, quizzes and events into the group chat as little cards.
import { getRoomId } from "@/lib/room";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon, type IconName } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { notifyChat } from "@/lib/push";
import { supabase } from "@/lib/supabase";

export type CardKind = "note" | "deck" | "quiz" | "event";
export type ChatCard = { kind: CardKind; id: number; title: string; sub?: string };

export const CARD_META: Record<CardKind, { icon: IconName; label: string; page: string; action: string; tone: string }> = {
  note: { icon: "notes", label: "Note", page: "/notes", action: "Read", tone: "bg-butter" },
  deck: { icon: "cards", label: "Flashcards", page: "/flashcards", action: "Study", tone: "bg-soft" },
  quiz: { icon: "quiz", label: "Quiz", page: "/quizzes", action: "Take it", tone: "bg-mint" },
  event: { icon: "calendar", label: "Event", page: "/schedule", action: "View", tone: "bg-peach" },
};

/** Quick messages to tap instead of typing, picked per kind. */
const QUICK: Record<CardKind, string[]> = {
  note: ["Read this before the exam", "Made this for us", "Is this right?"],
  deck: ["Study this with me", "Quiz yourselves", "New deck, try it"],
  quiz: ["Beat my score", "Try this quiz", "Quiz time"],
  event: ["Who's coming?", "Don't forget", "Join me"],
};

export const cardHref = (c: ChatCard) => `${CARD_META[c.kind].page}?open=${c.id}`;

export function cleanCard(c: ChatCard): ChatCard {
  return { kind: c.kind, id: c.id, title: c.title.slice(0, 200) || "Untitled", ...(c.sub ? { sub: c.sub.slice(0, 200) } : {}) };
}

/** Posts a card (plus an optional message) to the group chat. */
export async function shareToChat(card: ChatCard, text = "") {
  const { data, error } = await supabase
    .from("messages")
    .insert({ body: text.trim().slice(0, 2000), card: cleanCard(card), room_id: getRoomId() })
    .select("id")
    .single();
  if (error) throw new Error("Couldn't share it. Check your connection and try again.");
  notifyChat(data.id);
}

/** The card as it looks inside a chat bubble, the chat side panel or the share sheet. */
export function CardView({ card, mine = false, compact = false, preview = false }: { card: ChatCard; mine?: boolean; compact?: boolean; preview?: boolean }) {
  const m = CARD_META[card.kind] ?? CARD_META.note;
  const body = (
    <>
      <span className={`grid shrink-0 place-items-center rounded-2xl text-accent-ink ${m.tone} ${compact ? "size-10" : "size-12"}`}>
        <Icon name={m.icon} size={compact ? 20 : 24} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] font-bold uppercase tracking-wider text-muted">{m.label}</span>
        <span className={`block truncate font-display font-bold leading-snug ${compact ? "text-[15px]" : "text-base"}`}>{card.title}</span>
        {card.sub && <span className="block truncate text-xs text-muted">{card.sub}</span>}
      </span>
      {!compact && !preview && (
        <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-on-accent transition group-hover:gap-1.5">
          {m.action} <Icon name="arrowRight" size={13} />
        </span>
      )}
    </>
  );
  const cls = `group flex min-w-0 items-center gap-3 rounded-[1.1rem] border-[1.5px] bg-surface p-2 pr-3 text-left text-ink ${
    mine ? "border-transparent shadow-sm" : "border-line"
  } ${compact || preview ? "" : "sm:min-w-72"}`;
  if (preview) return <div className={cls}>{body}</div>;
  return (
    <Link href={cardHref(card)} className={`${cls} transition hover:-translate-y-0.5 ${mine ? "" : "hover:border-accent"}`}>
      {body}
    </Link>
  );
}

/**
 * "Share to chat" button. Opens a sheet (bottom sheet on phones, dialog on bigger screens)
 * with a preview of the card, quick messages and an optional note.
 * `small` is the round chip used on deck and quiz cards.
 */
export function ShareButton({ card, small = false, className = "" }: { card: ChatCard; small?: boolean; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-haspopup="dialog"
        title="Share to chat"
        className={
          small
            ? `inline-flex items-center gap-1.5 rounded-full bg-softer px-3 py-1.5 text-xs font-bold text-accent-ink transition hover:bg-soft ${className}`
            : `btn btn-ghost py-2 ${className}`
        }
      >
        <Icon name="share" size={small ? 15 : 18} /> {small ? "Share" : "Share to chat"}
      </button>
      {open && <ShareSheet card={card} onClose={() => setOpen(false)} />}
    </>
  );
}

function ShareSheet({ card, onClose }: { card: ChatCard; onClose: () => void }) {
  const [text, setText] = useState("");
  const [state, setState] = useState<"" | "sending" | "sent">("");
  const [error, setError] = useState("");
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Capture Escape first so a page modal underneath stays open.
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopPropagation();
      onClose();
    };
    window.addEventListener("keydown", esc, true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc, true);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  async function send() {
    if (state === "sending") return;
    setState("sending");
    setError("");
    try {
      await shareToChat(card, text);
      setState("sent");
    } catch (e) {
      setError((e as Error).message);
      setState("");
    }
  }

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-6"
      onMouseDown={onClose}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Share to chat"
        onMouseDown={(e) => e.stopPropagation()}
        className="card pop-in w-full rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] sm:max-w-md sm:rounded-b-[1.5rem] sm:p-6"
      >
        {state === "sent" ? (
          <div className="flex flex-col items-center py-2 text-center">
            <Mascot size={76} mood="happy" />
            <p className="mt-3 font-display text-2xl font-bold">Shared with the room</p>
            <p className="mt-1 text-sm text-muted">It&apos;s in the group chat now. Friends can open it right from there.</p>
            <div className="mt-5 w-full max-w-xs"><CardView card={card} preview /></div>
            <div className="mt-5 flex w-full gap-2">
              <button type="button" onClick={onClose} className="btn btn-ghost flex-1 py-2.5">Done</button>
              <Link href="/chat" className="btn btn-primary flex-1 py-2.5"><Icon name="chat" size={18} /> Open chat</Link>
            </div>
          </div>
        ) : (
          <>
            <div className="mb-4 flex items-center gap-3">
              <span className="grid size-10 place-items-center rounded-2xl bg-softer text-accent-ink"><Icon name="share" size={22} /></span>
              <div className="min-w-0 flex-1">
                <h2 className="font-display text-xl font-bold leading-tight">Share to chat</h2>
                <p className="text-sm text-muted">Everyone in this room will see it.</p>
              </div>
              <button type="button" onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted hover:bg-softer" aria-label="Close">
                <Icon name="close" size={18} />
              </button>
            </div>
            <div className="rounded-[1.4rem] bg-softer p-2.5">
              <CardView card={card} preview />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {QUICK[card.kind].map((q) => (
                <button
                  key={q}
                  type="button"
                  onClick={() => {
                    setText(q);
                    box.current?.focus();
                  }}
                  className={`rounded-full border-[1.5px] px-3 py-1 text-sm font-semibold transition ${
                    text === q ? "border-accent bg-softer text-accent-ink" : "border-line text-muted hover:border-accent hover:text-ink"
                  }`}
                >
                  {q}
                </button>
              ))}
            </div>
            <textarea
              ref={box}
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
              placeholder="Say something about it (optional)"
              className="input mt-3 resize-none py-2.5"
            />
            {error && <p className="mt-2 text-sm font-semibold text-red-500">{error}</p>}
            <div className="mt-4 flex gap-2">
              <button type="button" onClick={onClose} className="btn btn-ghost flex-1 py-2.5">Cancel</button>
              <button type="button" onClick={send} disabled={state === "sending"} className="btn btn-primary flex-[2] py-2.5 disabled:opacity-70">
                <Icon name="send" size={17} /> {state === "sending" ? "Sending..." : "Send to chat"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body,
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
