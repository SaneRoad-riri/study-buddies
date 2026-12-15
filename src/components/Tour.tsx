"use client";

import { useCallback, useEffect, useState } from "react";
import { Icon, type IconName } from "@/components/Icon";
import { Sticker, type StickerId } from "@/components/Stickers";
import { supabase } from "@/lib/supabase";

export const TOUR_KEY = "sb-tour-done";
export const TOUR_EVENT = "sb-tour-open";
export const openTour = () => window.dispatchEvent(new Event(TOUR_EVENT));

const STEPS: { sticker: StickerId; icon?: IconName; title: string; text: string }[] = [
  { sticker: "study", title: "Welcome to Study Buddies!", text: "This is your room's study space. You can make or join more rooms from the room name at the top. Here's a quick tour so you know where everything is." },
  { sticker: "done", icon: "timer", title: "Focus timer", text: "Start a pomodoro and every finished session counts toward your hours on the Leaderboard and Progress. Try Focus mode for a full-screen timer with no distractions." },
  { sticker: "break", icon: "room", title: "Study call", text: "See who's studying right now, who's on a break and who's asleep. Post what you're working on today and cheer each other on." },
  { sticker: "exam", icon: "cards", title: "Notes, flashcards and quizzes", text: "Share notes, review decks that bring back the cards you keep missing, and quiz each other. The AI can turn a PDF into notes, flashcards or a quiz." },
  { sticker: "thanks", icon: "chat", title: "Group chat", text: "Reply, react with Mochi faces, send stickers, and share notes or quizzes as cards your friends can open." },
  { sticker: "goodluck", icon: "user", title: "Make it yours", text: "In Profile, pick your critter, theme color and subjects, and choose when the app notifies you. Good luck studying!" },
];

/** A short walkthrough shown the first time someone opens the app (and again from Profile).
 *  Finishing or skipping it is saved on the account, so it stays off on every phone and laptop. */
export function Tour({ name, userId, doneOnAccount }: { name: string; userId: string; doneOnAccount: boolean }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);

  useEffect(() => {
    const show = () => {
      setI(0);
      setOpen(true);
    };
     
    const doneHere = !!localStorage.getItem(TOUR_KEY);
    if (doneOnAccount) {
      if (!doneHere) localStorage.setItem(TOUR_KEY, "1");
    } else if (doneHere) {
      // skipped on this device before the account remembered it: save it now
      supabase.from("profiles").update({ tour_done: true }).eq("id", userId).then();
    } else show();
    window.addEventListener(TOUR_EVENT, show);
    return () => window.removeEventListener(TOUR_EVENT, show);
  }, [doneOnAccount, userId]);

  const finish = useCallback(() => {
    localStorage.setItem(TOUR_KEY, "1");
    setOpen(false);
    supabase.from("profiles").update({ tour_done: true }).eq("id", userId).then();
  }, [userId]);

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") finish();
      if (e.key === "ArrowRight") setI((x) => Math.min(STEPS.length - 1, x + 1));
      if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [open, finish]);


  if (!open) return null;
  const s = STEPS[i];
  const last = i === STEPS.length - 1;
  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 backdrop-blur-[2px] sm:items-center sm:p-6">
      <div role="dialog" aria-modal="true" aria-label="Welcome tour" className="card w-full max-w-md rounded-b-none p-6 text-center sm:rounded-b-[1.5rem]">
        <div className="flex justify-end">
          <button onClick={finish} className="text-sm font-bold text-muted hover:text-ink">Skip</button>
        </div>
        <div key={i} className="pop-in">
          <div className="mx-auto w-fit"><Sticker id={s.sticker} size={130} label={false} /></div>
          <p className="mt-3 flex items-center justify-center gap-2 font-display text-2xl font-bold">
            {s.icon && <Icon name={s.icon} size={22} className="text-accent" />}
            {i === 0 ? `Hi ${name.split(" ")[0]}!` : s.title}
          </p>
          <p className="mt-2 min-h-[4.5rem] text-muted">{i === 0 ? `${s.title} ${s.text}` : s.text}</p>
        </div>
        <div className="mt-4 flex justify-center gap-1.5" aria-hidden>
          {STEPS.map((_, k) => (
            <span key={k} className={`h-2 rounded-full transition-all ${k === i ? "w-6 bg-accent" : "w-2 bg-soft"}`} />
          ))}
        </div>
        <div className="mt-5 flex gap-2">
          {i > 0 && <button onClick={() => setI(i - 1)} className="btn btn-ghost flex-1">Back</button>}
          <button onClick={() => (last ? finish() : setI(i + 1))} className="btn btn-primary flex-1">
            {last ? "Let's study!" : i === 0 ? "Show me" : "Next"}
          </button>
        </div>
        <p className="mt-3 text-xs text-muted">Step {i + 1} of {STEPS.length}</p>
      </div>
    </div>
  );
}
