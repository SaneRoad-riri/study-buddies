"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";

export function PageHeader({ title, subtitle, action }: { title: string; subtitle?: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="font-display text-3xl font-bold">{title}</h1>
        {subtitle && <p className="text-muted">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

export function Modal({ open, onClose, title, children, wide }: { open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean }) {
  useEffect(() => {
    if (!open) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", esc);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", esc);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 backdrop-blur-[2px] sm:items-center sm:p-6" onMouseDown={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onMouseDown={(e) => e.stopPropagation()}
        className={`card max-h-[92vh] w-full overflow-y-auto rounded-b-none p-6 sm:rounded-b-[1.5rem] ${wide ? "sm:max-w-3xl" : "sm:max-w-lg"}`}
      >
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="font-display text-2xl font-bold">{title}</h2>
          <button onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted hover:bg-softer" aria-label="Close">
            <Icon name="close" size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="card mt-6 grid place-items-center gap-2 p-10 text-center">
      <Mascot size={72} mood="wow" />
      <p className="mt-2 font-display text-xl font-bold">{title}</p>
      <p className="max-w-sm text-muted">{text}</p>
      {action && <div className="mt-3">{action}</div>}
    </div>
  );
}

export function Loading() {
  return (
    <div className="grid h-64 place-items-center">
      <div className="floaty"><Mascot size={60} mood="sleepy" /></div>
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="text-xs font-bold tracking-widest text-muted">{label.toUpperCase()}</span>
      <div className="mt-1.5">{children}</div>
      {hint && <span className="mt-1 block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export function SubjectTag({ subject }: { subject: string | null }) {
  if (!subject) return null;
  return <span className="inline-block w-fit max-w-full truncate rounded-full bg-softer px-2.5 py-0.5 text-xs font-bold text-accent-ink">{subject}</span>;
}

export function SearchBox({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  return (
    <div className="relative">
      <svg className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-muted" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <circle cx="11" cy="11" r="6.5" />
        <path d="m16 16 4 4" />
      </svg>
      <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="input py-2.5 pl-10" />
    </div>
  );
}

export function timeAgo(iso: string) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  if (s < 86400 * 7) return `${Math.floor(s / 86400)}d ago`;
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export function ScopeToggle({ scope, onChange, hasMine }: { scope: "mine" | "all"; onChange: (s: "mine" | "all") => void; hasMine: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="inline-flex rounded-full bg-softer p-1 text-sm font-bold">
        {(["mine", "all"] as const).map((s) => (
          <button
            key={s}
            onClick={() => onChange(s)}
            className={`rounded-full px-3.5 py-1.5 transition ${scope === s ? "bg-surface text-accent-ink shadow-sm" : "text-muted hover:text-ink"}`}
          >
            {s === "mine" ? "My subjects" : "Everything"}
          </button>
        ))}
      </div>
      {scope === "mine" && !hasMine && (
        <a href="/profile#subjects" className="text-xs font-bold text-accent-ink underline underline-offset-2">Pick your subjects</a>
      )}
    </div>
  );
}

/** Paste text, pick how many, and let the AI draft something. */
export function AiBox({
  label,
  countLabel,
  defaultCount = 10,
  maxCount = 30,
  onGenerate,
  onClose,
}: {
  label: string;
  countLabel?: string;
  defaultCount?: number;
  maxCount?: number;
  onGenerate: (text: string, count: number) => Promise<void>;
  onClose: () => void;
}) {
  const [text, setText] = useState("");
  const [count, setCount] = useState(defaultCount);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function go() {
    setBusy(true);
    setError("");
    try {
      await onGenerate(text, count);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }
  return (
    <div className="space-y-3 rounded-2xl border-[1.5px] border-accent bg-softer p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 font-bold text-accent-ink"><Icon name="sparkle" size={18} /> {label}</p>
        <button type="button" onClick={onClose} className="text-muted hover:text-ink" aria-label="Close"><Icon name="close" size={16} /></button>
      </div>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="Paste your lesson, reviewer or lecture notes here..."
        className="input min-h-32 bg-surface"
      />
      <div className="flex flex-wrap items-center justify-between gap-3">
        {countLabel ? (
          <label className="flex items-center gap-2 text-sm font-bold text-muted">
            {countLabel}
            <input type="number" min={3} max={maxCount} value={count} onChange={(e) => setCount(Math.max(3, Math.min(maxCount, Number(e.target.value) || 3)))} className="input w-20 py-1.5 text-center" />
          </label>
        ) : <span />}
        <button type="button" onClick={go} disabled={busy || text.trim().length < 40} className="btn btn-primary disabled:opacity-50">
          {busy ? "Thinking..." : <><Icon name="sparkle" size={17} /> Generate</>}
        </button>
      </div>
      <p className="text-xs text-muted">AI can make mistakes. Check the result before you save it.</p>
      {error && <p className="rounded-xl bg-peach p-2.5 text-sm font-semibold">{error}</p>}
    </div>
  );
}
