"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { useSubjects } from "@/lib/subjects";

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

/** Grey placeholder cards while a page loads. */
export function Loading({ rows = 6 }: { rows?: number }) {
  return (
    <div className="mt-6" aria-busy="true" aria-label="Loading">
      <div className="skeleton h-11 w-full max-w-xs rounded-full" />
      <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="card space-y-3 p-5">
            <div className="skeleton h-5 w-20 rounded-full" />
            <div className="skeleton h-6 w-4/5" />
            <div className="skeleton h-4 w-full" />
            <div className="skeleton h-4 w-2/3" />
            <div className="flex items-center gap-2 pt-2">
              <div className="skeleton size-6 rounded-full" />
              <div className="skeleton h-3 w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Placeholder rows for lists (leaderboard, chat). */
export function LoadingList({ rows = 5, bubbles = false }: { rows?: number; bubbles?: boolean }) {
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }, (_, i) =>
        bubbles ? (
          <div key={i} className={`flex items-end gap-2 ${i % 3 === 1 ? "flex-row-reverse" : ""}`}>
            {i % 3 !== 1 && <div className="skeleton size-8 shrink-0 rounded-full" />}
            <div className="skeleton h-10 rounded-3xl" style={{ width: `${30 + ((i * 37) % 35)}%` }} />
          </div>
        ) : (
          <div key={i} className="card flex items-center gap-4 p-4">
            <div className="skeleton size-8 rounded-full" />
            <div className="skeleton size-11 rounded-full" />
            <div className="flex-1 space-y-2">
              <div className="skeleton h-4 w-1/3" />
              <div className="skeleton h-3 w-1/2" />
            </div>
            <div className="skeleton h-6 w-16" />
          </div>
        ),
      )}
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
  const { colorOf } = useSubjects();
  if (!subject) return null;
  const c = colorOf(subject);
  return (
    <span
      className="inline-block w-fit max-w-full truncate rounded-full bg-softer px-2.5 py-0.5 text-xs font-bold text-accent-ink"
      style={c ? { background: `color-mix(in oklab, ${c} 18%, var(--surface))`, color: `color-mix(in oklab, ${c} 75%, var(--ink))` } : undefined}
    >
      {subject}
    </span>
  );
}

/** Choose a subject from the shared list (search as you type), or add a new one. Warns about look-alikes. */
export function SubjectPicker({ value, onChange, placeholder = "Pick a subject" }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  const subs = useSubjects();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const typed = q.trim();
  const exact = typed ? subs.find(typed) : null;
  const list = subs.all.filter((x) => !typed || x.name.toLowerCase().includes(typed.toLowerCase()));
  const alike = typed && !exact ? subs.similar(typed).filter((x) => !list.includes(x)) : [];
  const pick = (v: string) => {
    onChange(v);
    setQ("");
    setOpen(false);
  };
  const dot = (name: string) => <span className="size-2.5 shrink-0 rounded-full" style={{ background: subs.colorOf(name) ?? "var(--accent)" }} />;

  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <div className="relative">
        {value && !open && <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2">{dot(value)}</span>}
        <input
          value={open ? q : value}
          onChange={(e) => {
            setQ(e.target.value);
            setOpen(true);
          }}
          onFocus={() => {
            setQ("");
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && open) {
              e.stopPropagation();
              setOpen(false);
            }
            if (e.key === "Enter") {
              e.preventDefault();
              if (exact) pick(exact.name);
              else if (list.length === 1) pick(list[0].name);
            }
          }}
          placeholder={value || placeholder}
          maxLength={40}
          className={`input ${value && !open ? "pl-9" : ""}`}
        />
      </div>
      {open && (
        <div className="absolute inset-x-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-2xl border-[1.5px] border-line bg-surface p-1.5 shadow-lg">
          {alike.length > 0 && (
            <div className="mb-1 rounded-xl bg-butter p-2">
              <p className="px-1 text-xs font-bold">Did you mean...</p>
              {alike.map((x) => (
                <button key={x.id} type="button" onClick={() => pick(x.name)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-sm font-bold hover:bg-white/60">
                  {dot(x.name)} {x.name}
                </button>
              ))}
            </div>
          )}
          {list.map((x) => (
            <button
              key={x.id}
              type="button"
              onClick={() => pick(x.name)}
              className={`flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-semibold hover:bg-softer ${x.name === value ? "bg-soft" : ""}`}
            >
              {dot(x.name)}
              <span className="flex-1 truncate">{x.name}</span>
              {subs.mine.has(x.id) && <span className="text-[10px] font-bold text-muted">MINE</span>}
            </button>
          ))}
          {typed && !exact && (
            <button type="button" onClick={() => pick(typed)} className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm font-bold text-accent-ink hover:bg-softer">
              <Icon name="plus" size={15} /> Add &quot;{typed}&quot; as a new subject
            </button>
          )}
          {!typed && list.length === 0 && <p className="px-3 py-2 text-sm text-muted">No subjects yet. Type one to add it.</p>}
          {value && (
            <button type="button" onClick={() => pick("")} className="mt-1 w-full rounded-xl px-3 py-2 text-left text-xs font-bold text-muted hover:bg-softer">
              No subject
            </button>
          )}
        </div>
      )}
    </div>
  );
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
        <a href="/profile#subjects" className="inline-block py-1 text-xs font-bold text-accent-ink underline underline-offset-2">Pick your subjects</a>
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
  const [info, setInfo] = useState("");
  async function readFile(f: File | undefined) {
    if (!f) return;
    setError("");
    setInfo("Reading " + f.name + "...");
    try {
      const { extractText } = await import("@/lib/pdf");
      const r = await extractText(f, f.name);
      setText(r.text);
      setInfo(r.usedPages < r.pages ? `Read pages 1 to ${r.usedPages} of ${r.pages} (the AI takes about 12 pages at a time).` : `Read ${f.name}${r.pages > 1 ? ` (${r.pages} pages)` : ""}.`);
    } catch (e) {
      setInfo("");
      setError(e instanceof Error ? e.message : "Couldn't read that file.");
    }
  }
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
      <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border-[1.5px] border-dashed border-accent bg-surface px-3 py-3 text-sm font-bold text-accent-ink hover:bg-soft">
        <Icon name="notes" size={18} /> Read a PDF from this device
        <input type="file" accept=".pdf,.txt,application/pdf,text/plain" className="hidden" onChange={(e) => { readFile(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <p className="-mt-1.5 text-center text-xs text-muted">Read on your device only. The file is not uploaded or saved.</p>
      {info && <p className="text-xs font-semibold text-muted">{info}</p>}
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={6}
        placeholder="...or paste your lesson, reviewer or lecture notes here"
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
