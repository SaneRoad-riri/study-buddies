"use client";

import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { type PushState, disablePush, enablePush, pushState } from "@/lib/push";
import { deleteSubject, ensureSubject, toggleMySubject, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

export function MySubjects() {
  const { session, profile } = useMe();
  const subs = useSubjects();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    await ensureSubject(name);
    setName("");
    setBusy(false);
  }

  return (
    <section id="subjects" className="card scroll-mt-6 p-6">
      <h2 className="font-display text-xl font-bold">My subjects</h2>
      <p className="mb-4 text-sm text-muted">
        Tick the subjects you take. Notes, flashcards, quizzes and the schedule show these first. You can still switch to Everything.
      </p>
      <div className="flex flex-wrap gap-2">
        {subs.all.map((s) => {
          const on = subs.mine.has(s.id);
          const canDelete = s.created_by === session.user.id || profile.is_admin;
          return (
            <span key={s.id} className="group inline-flex items-center">
              <button
                onClick={() => toggleMySubject(s.id, !on)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-bold transition ${
                  on ? "border-accent bg-accent text-white" : "border-line text-muted hover:border-accent hover:text-ink"
                }`}
              >
                {on && <Icon name="check" size={14} />}
                {s.name}
              </button>
              {canDelete && (
                <button
                  onClick={() => confirm(`Remove "${s.name}" from the subject list for everyone? Notes and decks keep their label.`) && deleteSubject(s.id)}
                  className="ml-0.5 hidden rounded-full p-1 text-muted hover:text-red-500 group-hover:block"
                  aria-label={`Remove ${s.name}`}
                >
                  <Icon name="close" size={13} />
                </button>
              )}
            </span>
          );
        })}
        {subs.ready && subs.all.length === 0 && <p className="text-sm text-muted">No subjects yet. Add the first one below.</p>}
      </div>
      <form onSubmit={add} className="mt-4 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Add a subject, like BIO 101" className="input flex-1" />
        <button disabled={busy || !name.trim()} className="btn btn-primary shrink-0 disabled:opacity-50"><Icon name="plus" size={17} /> Add</button>
      </form>
    </section>
  );
}

const NOTIFY: { v: "all" | "mentions" | "off"; label: string; text: string }[] = [
  { v: "all", label: "Every message", text: "Get a ping for every chat message." },
  { v: "mentions", label: "Only @mentions", text: "Only when someone writes @yourname or @everyone." },
  { v: "off", label: "Off", text: "No chat pings. The red badge still shows." },
];

export function Notifications() {
  const { profile, reloadProfile } = useMe();
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    pushState().then(setState);
  }, []);

  async function setPref(patch: Partial<{ notify: string; streak_reminder: boolean }>) {
    await supabase.from("profiles").update(patch).eq("id", profile.id);
    reloadProfile();
  }
  async function toggleDevice() {
    setBusy(true);
    setError("");
    try {
      setState(state === "on" ? await disablePush() : await enablePush());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }

  return (
    <section className="card p-6">
      <h2 className="font-display text-xl font-bold">Notifications</h2>
      <p className="mb-4 text-sm text-muted">Turn them on separately on each phone or laptop you use.</p>

      <div className="rounded-2xl bg-softer p-4">
        {state === "needs-install" ? (
          <div className="text-sm">
            <p className="font-bold">On iPhone, add Study Buddies to your Home Screen first.</p>
            <p className="mt-1 text-muted">In Safari, tap the Share button, then &quot;Add to Home Screen&quot;. Open it from there and come back to this page.</p>
          </div>
        ) : state === "unsupported" ? (
          <p className="text-sm text-muted">This browser can&apos;t show notifications. Try Chrome, Edge, Firefox or Safari.</p>
        ) : state === "denied" ? (
          <p className="text-sm text-muted">Notifications are blocked for this site. Allow them in your browser&apos;s site settings, then reload.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="font-bold">{state === "on" ? "On for this device" : "Off on this device"}</p>
              <p className="text-sm text-muted">{state === "on" ? "You'll get pings even when the site is closed." : "Turn on to get chat pings and streak reminders."}</p>
            </div>
            <button onClick={toggleDevice} disabled={busy || state === null} className={`btn ${state === "on" ? "btn-ghost" : "btn-primary"} disabled:opacity-50`}>
              {busy ? "..." : state === "on" ? "Turn off" : "Turn on"}
            </button>
          </div>
        )}
        {error && <p className="mt-2 text-sm font-semibold text-red-500">{error}</p>}
      </div>

      <p className="mt-5 text-xs font-bold tracking-widest text-muted">GROUP CHAT</p>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        {NOTIFY.map((o) => (
          <button
            key={o.v}
            onClick={() => setPref({ notify: o.v })}
            className={`rounded-2xl border-[1.5px] p-3 text-left transition ${profile.notify === o.v ? "border-accent bg-soft" : "border-line hover:border-accent"}`}
          >
            <p className="font-bold">{o.label}</p>
            <p className="text-xs text-muted">{o.text}</p>
          </button>
        ))}
      </div>

      <label className="mt-5 flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-[1.5px] border-line p-3">
        <span>
          <span className="block font-bold">Streak reminder</span>
          <span className="text-xs text-muted">At 8 PM, if you studied yesterday but not yet today.</span>
        </span>
        <input
          type="checkbox"
          checked={profile.streak_reminder}
          onChange={(e) => setPref({ streak_reminder: e.target.checked })}
          className="size-5 accent-[var(--accent)]"
        />
      </label>
    </section>
  );
}
