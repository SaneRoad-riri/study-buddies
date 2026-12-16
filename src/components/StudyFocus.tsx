"use client";

// Full-screen "focus mode" used by quizzes and flashcards: one thing at a time,
// a progress bar, no sidebar or chat, and keyboard shortcuts.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Icon } from "@/components/Icon";

export function FocusShell({
  title,
  label,
  progress,
  onExit,
  timer,
  hint,
  children,
}: {
  title: string;
  label?: string;
  progress?: number; // 0..1, hidden when undefined
  onExit: () => void;
  timer?: React.ReactNode;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);
  useEffect(() => {
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        onExit();
      }
    };
    window.addEventListener("keydown", esc, true);
    return () => window.removeEventListener("keydown", esc, true);
  }, [onExit]);

  if (!mounted) return null;
  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-[70] flex flex-col overflow-y-auto"
      style={{ background: "radial-gradient(circle at 50% 20%, var(--softer), var(--bg) 70%)" }}
    >
      <header className="sticky top-0 z-10 bg-[color-mix(in_oklab,var(--bg)_80%,transparent)] backdrop-blur-sm">
        <div className="mx-auto flex max-w-3xl items-center gap-3 px-4 pb-2 pt-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold leading-tight">{title}</p>
            {label && <p className="truncate text-xs font-bold uppercase tracking-[0.15em] text-accent-ink">{label}</p>}
          </div>
          {timer}
          <button onClick={onExit} className="btn btn-ghost shrink-0 bg-surface px-3 py-2 text-sm" aria-label="Exit focus mode">
            <Icon name="close" size={16} /> <span className="hidden sm:inline">Exit</span>
          </button>
        </div>
        {progress !== undefined && (
          <div className="mx-auto max-w-3xl px-4 pb-2 sm:px-6">
            <div className="h-2 overflow-hidden rounded-full bg-soft">
              <div className="h-full rounded-full bg-accent transition-[width] duration-300" style={{ width: `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%` }} />
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col justify-center px-4 py-6 sm:px-6">{children}</main>
      {hint && (
        <footer className="hidden items-center justify-center gap-2 pb-5 text-xs font-semibold text-muted sm:flex">
          <Icon name="keyboard" size={15} /> {hint}
        </footer>
      )}
    </div>,
    document.body,
  );
}

export const Key = ({ children }: { children: React.ReactNode }) => (
  <kbd className="rounded-md border-[1.5px] border-line bg-surface px-1.5 py-px font-sans text-[11px] font-bold text-ink">{children}</kbd>
);

/** Counts down to endAt and calls onEnd once at zero. */
export function Countdown({ endAt, onEnd }: { endAt: number; onEnd: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const end = useRef(onEnd);
  useEffect(() => {
    end.current = onEnd;
  });
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const left = Math.max(0, Math.ceil((endAt - now) / 1000));
  useEffect(() => {
    if (left === 0 && !fired.current) {
      fired.current = true;
      end.current();
    }
  }, [left]);
  const low = left <= 60;
  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 font-display text-base font-bold tabular-nums ${low ? "bg-peach text-red-500" : "bg-surface text-ink"}`}
      aria-label={`${Math.floor(left / 60)} minutes ${left % 60} seconds left`}
    >
      <Icon name="clock" size={16} />
      {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
    </span>
  );
}

/** One answer choice. state: idle / chosen (exam pick) / right / wrong / dim */
export function Choice({ n, text, state, disabled, onClick }: { n: number; text: string; state: "idle" | "chosen" | "right" | "wrong" | "dim"; disabled?: boolean; onClick: () => void }) {
  const look = {
    idle: "border-line bg-surface hover:border-accent hover:-translate-y-px",
    chosen: "border-accent bg-soft",
    right: "border-[#3fb68b] bg-mint",
    wrong: "border-red-400 bg-peach",
    dim: "border-line bg-surface opacity-55",
  }[state];
  return (
    <button disabled={disabled} onClick={onClick} className={`flex w-full items-start gap-3 rounded-2xl border-[1.5px] px-4 py-3.5 text-left font-semibold transition ${look}`}>
      <span className={`grid size-7 shrink-0 place-items-center rounded-full text-sm font-bold ${state === "chosen" ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}>
        {state === "right" ? <Icon name="check" size={14} /> : state === "wrong" ? <Icon name="close" size={14} /> : n}
      </span>
      <span className="whitespace-pre-wrap pt-0.5">{text}</span>
    </button>
  );
}

/** Keyboard shortcuts while a focus screen is open. Ignores typing in inputs. */
export function useKeys(handler: (e: KeyboardEvent) => void) {
  const h = useRef(handler);
  useEffect(() => {
    h.current = handler;
  });
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if ((e.target as HTMLElement)?.closest?.("input, textarea, select")) return;
      h.current(e);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, []);
}
