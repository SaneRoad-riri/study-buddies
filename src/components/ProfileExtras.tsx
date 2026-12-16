"use client";

import { readableOn } from "@/lib/theme";
import { useRooms } from "@/lib/room";
import { useEffect, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { type PushState, disablePush, enablePush, pushState } from "@/lib/push";
import { SUBJECT_COLORS, type Subject, deleteSubject, ensureSubject, mergeSubject, renameSubject, setSubjectColor, toggleMySubject, useSubjects } from "@/lib/subjects";
import { Modal } from "@/components/ui";
import { supabase } from "@/lib/supabase";

export function MySubjects() {
  const { isRoomAdmin, room } = useRooms();
  const subs = useSubjects();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const alike = name.trim() && !subs.find(name) ? subs.similar(name) : [];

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
        Tick the subjects you take. Notes, flashcards, quizzes and the schedule show these first. You can still switch to Everything. Each room has its own list; this is {room?.name ?? "this room"}&apos;s.
      </p>
      <div className="flex flex-wrap gap-2">
        {subs.all.map((s) => {
          const on = subs.mine.has(s.id);
          const c = subs.colorOf(s.name)!;
          return (
            <span key={s.id} className="inline-flex items-center rounded-full border-[1.5px] transition" style={{ borderColor: on ? c : "var(--line)", background: on ? c : "transparent" }}>
              <button
                onClick={() => toggleMySubject(s.id, !on)}
                aria-pressed={on}
                className={`inline-flex items-center gap-1.5 py-1.5 pl-3.5 pr-2 text-sm font-bold ${on ? "" : "text-muted hover:text-ink"}`}
                style={on ? { color: readableOn(c) } : undefined}
              >
                {on ? <Icon name="check" size={14} /> : <span className="size-2.5 rounded-full" style={{ background: c }} />}
                {s.name}
              </button>
              <button
                onClick={() => setEditing(s)}
                className={`mr-1 grid size-6 place-items-center rounded-full ${on ? "opacity-80 hover:bg-white/20" : "text-muted hover:bg-softer"}`}
                style={on ? { color: readableOn(c) } : undefined}
                aria-label={`Edit ${s.name}`}
              >
                <Icon name="palette" size={14} />
              </button>
            </span>
          );
        })}
        {subs.ready && subs.all.length === 0 && <p className="text-sm text-muted">No subjects yet. Add the first one below.</p>}
      </div>
      <p className="mt-2 text-xs text-muted">Tap a subject to tick it. Tap the palette to change its color{isRoomAdmin ? ", rename it or merge duplicates" : " or rename one you added"}.</p>
      <form onSubmit={add} className="mt-4 flex gap-2">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Add a subject, like BIO 101" className="input flex-1" />
        <button disabled={busy || !name.trim()} className="btn btn-primary shrink-0 disabled:opacity-50"><Icon name="plus" size={17} /> Add</button>
      </form>
      {alike.length > 0 && (
        <p className="mt-2 rounded-xl bg-butter p-2.5 text-sm">
          Did you mean{" "}
          {alike.map((x, i) => (
            <span key={x.id}>
              {i > 0 && " or "}
              <button type="button" onClick={() => { if (!subs.mine.has(x.id)) toggleMySubject(x.id, true); setName(""); }} className="font-bold underline">{x.name}</button>
            </span>
          ))}
          ? Tap it to tick it instead of adding a new one.
        </p>
      )}
      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing ? `Edit ${editing.name}` : ""}>
        {editing && <EditSubject subject={editing} onClose={() => setEditing(null)} />}
      </Modal>
    </section>
  );
}

function EditSubject({ subject, onClose }: { subject: Subject; onClose: () => void }) {
  const { session } = useMe();
  const { isRoomAdmin } = useRooms();
  const subs = useSubjects();
  const canEdit = subject.created_by === session.user.id || isRoomAdmin;
  const [name, setName] = useState(subject.name);
  const [into, setInto] = useState<number | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const current = subs.all.find((x) => x.id === subject.id) ?? subject;
  const color = subs.colorOf(current.name);

  async function run(f: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await f();
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setBusy(false);
  }

  if (!canEdit)
    return <p className="text-sm text-muted">Only the person who added this subject, or a room admin, can change it.</p>;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold tracking-widest text-muted">COLOR</p>
        <div className="mt-2 flex flex-wrap gap-2">
          {SUBJECT_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setSubjectColor(subject.id, c).catch((e) => setError(e.message))}
              aria-label={`Color ${c}`}
              className={`size-9 rounded-full transition ${color === c ? "ring-2 ring-offset-2 ring-[var(--ink)]" : "hover:scale-110"}`}
              style={{ background: c }}
            />
          ))}
        </div>
        <p className="mt-2 text-xs text-muted">Used on the calendar and on subject tags, for everyone in the room.</p>
      </div>

      <form onSubmit={(e) => { e.preventDefault(); run(() => renameSubject(subject.id, name)); }}>
        <p className="text-xs font-bold tracking-widest text-muted">RENAME</p>
        <div className="mt-2 flex gap-2">
          <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} className="input flex-1" />
          <button disabled={busy || !name.trim() || name.trim() === current.name} className="btn btn-primary shrink-0 disabled:opacity-50">Rename</button>
        </div>
        <p className="mt-2 text-xs text-muted">Every note, deck, quiz and event with this subject gets the new name.</p>
      </form>

      {isRoomAdmin && (
        <div>
          <p className="text-xs font-bold tracking-widest text-muted">MERGE A DUPLICATE</p>
          <div className="mt-2 flex gap-2">
            <select aria-label="Merge into another subject" value={into} onChange={(e) => setInto(e.target.value ? Number(e.target.value) : "")} className="input flex-1">
              <option value="">Merge &quot;{current.name}&quot; into...</option>
              {subs.all.filter((x) => x.id !== subject.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
            <button
              disabled={busy || into === ""}
              onClick={() => confirm(`Move everything from "${current.name}" into "${subs.all.find((x) => x.id === into)?.name}" and remove "${current.name}"?`) && run(() => mergeSubject(subject.id, into as number))}
              className="btn btn-primary shrink-0 disabled:opacity-50"
            >
              Merge
            </button>
          </div>
          <p className="mt-2 text-xs text-muted">Use this when the same class got added twice, like &quot;Bio&quot; and &quot;Biology&quot;.</p>
        </div>
      )}

      {error && <p className="rounded-xl bg-peach p-2.5 text-sm font-semibold">{error}</p>}
      <div className="flex justify-between border-t-[1.5px] border-line pt-4">
        <button
          onClick={() => confirm(`Remove "${current.name}" from the list for everyone? Notes and decks keep their label.`) && run(() => deleteSubject(subject.id))}
          className="btn btn-ghost text-red-500"
        >
          <Icon name="trash" size={16} /> Remove subject
        </button>
        <button onClick={onClose} className="btn btn-ghost">Done</button>
      </div>
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, h) => h);
const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}:00 ${h < 12 ? "AM" : "PM"}`;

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

  async function setPref(patch: Partial<{ notify: string; streak_reminder: boolean; reminder_hour: number; quiet_start: number | null; quiet_end: number | null }>) {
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

      <div className="mt-5 rounded-2xl border-[1.5px] border-line p-3">
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block font-bold">Streak reminder</span>
            <span className="text-xs text-muted">If you studied yesterday but not yet today.</span>
          </span>
          <input type="checkbox" checked={profile.streak_reminder} onChange={(e) => setPref({ streak_reminder: e.target.checked })} className="size-5 accent-[var(--accent)]" />
        </label>
        {profile.streak_reminder && (
          <label className="mt-3 flex items-center gap-2 text-sm font-semibold text-muted">
            Remind me at
            <select value={profile.reminder_hour} onChange={(e) => setPref({ reminder_hour: Number(e.target.value) })} className="input w-auto py-1.5">
              {HOURS.filter((h) => h >= 6).map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </label>
        )}
      </div>

      <div className="mt-3 rounded-2xl border-[1.5px] border-line p-3">
        <label className="flex cursor-pointer items-center justify-between gap-4">
          <span>
            <span className="block font-bold">Quiet hours</span>
            <span className="text-xs text-muted">No chat pings during these hours, like while you sleep.</span>
          </span>
          <input
            type="checkbox"
            checked={profile.quiet_start != null}
            onChange={(e) => setPref(e.target.checked ? { quiet_start: 23, quiet_end: 7 } : { quiet_start: null, quiet_end: null })}
            className="size-5 accent-[var(--accent)]"
          />
        </label>
        {profile.quiet_start != null && (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm font-semibold text-muted">
            From
            <select aria-label="Quiet hours start" value={profile.quiet_start} onChange={(e) => setPref({ quiet_start: Number(e.target.value) })} className="input w-auto py-1.5">
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
            to
            <select aria-label="Quiet hours end" value={profile.quiet_end ?? 7} onChange={(e) => setPref({ quiet_end: Number(e.target.value) })} className="input w-auto py-1.5">
              {HOURS.map((h) => <option key={h} value={h}>{hourLabel(h)}</option>)}
            </select>
          </div>
        )}
      </div>
      <p className="mt-2 text-xs text-muted">Times are Philippine time.</p>
    </section>
  );
}
