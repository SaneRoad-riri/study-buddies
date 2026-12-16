"use client";

import { getRoomId, useRooms } from "@/lib/room";
import { useCallback, useMemo, useState } from "react";
import { ShareButton, useOpenParam } from "@/components/Share";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Empty, Field, Modal, PageHeader, ScopeToggle, SubjectPicker, SubjectTag } from "@/components/ui";
import { type EventKind, KINDS, type StudyEvent, daysUntil, useEvents, useMembers, whenLabel } from "@/lib/data";
import { SUBJECT_COLORS, ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { supabase } from "@/lib/supabase";

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function pad(n: number) {
  return String(n).padStart(2, "0");
}
function localDate(d: Date) {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
function sameDay(a: Date, b: Date) {
  return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
}
function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Event color: its own, else its subject's, else null (falls back to the type's pastel). */
function useEventColor() {
  const { colorOf } = useSubjects();
  return (e: Pick<StudyEvent, "color" | "subject">) => e.color || colorOf(e.subject);
}
const tint = (c: string, pct = 22) => ({ background: `color-mix(in oklab, ${c} ${pct}%, var(--surface))` });

function EventEditor({ event, day, onClose }: { event: Partial<StudyEvent> | null; day: Date | null; onClose: () => void }) {
  const start = event?.starts_at ? new Date(event.starts_at) : null;
  const [title, setTitle] = useState(event?.title ?? "");
  const [kind, setKind] = useState<EventKind>(event?.kind ?? "study");
  const [date, setDate] = useState(localDate(start ?? day ?? new Date()));
  const [time, setTime] = useState(start ? `${pad(start.getHours())}:${pad(start.getMinutes())}` : "19:00");
  const [note, setNote] = useState(event?.note ?? "");
  const [subject, setSubject] = useState(event?.subject ?? "");
  const [color, setColor] = useState<string | null>(event?.color ?? null);
  const { colorOf } = useSubjects();
  const subjectColor = colorOf(subject);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return setError("Give it a name first.");
    setBusy(true);
    const row = { title: title.trim().slice(0, 120), kind, starts_at: new Date(`${date}T${time || "00:00"}`).toISOString(), note: note.trim() || null, subject: await ensureSubject(subject), color };
    const { error } = event?.id ? await supabase.from("events").update(row).eq("id", event.id) : await supabase.from("events").insert({ ...row, room_id: getRoomId() });
    setBusy(false);
    if (error) return setError(error.message);
    onClose();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="What">
        <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Biology midterm" maxLength={120} autoFocus />
      </Field>
      <Field label="Subject (optional)">
        <SubjectPicker value={subject} onChange={setSubject} placeholder="None" />
      </Field>
      <Field label="Color">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setColor(null)}
            className={`flex items-center gap-1.5 rounded-full border-[1.5px] px-3 py-1 text-xs font-bold ${color === null ? "border-accent bg-soft text-accent-ink" : "border-line text-muted"}`}
          >
            <span className="size-3 rounded-full" style={{ background: subjectColor ?? KINDS[kind].dot }} />
            {subjectColor ? "Subject color" : "Default"}
          </button>
          {SUBJECT_COLORS.map((c) => (
            <button
              type="button"
              key={c}
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              className={`size-7 rounded-full transition ${color === c ? "ring-2 ring-offset-2 ring-[var(--ink)]" : "hover:scale-110"}`}
              style={{ background: c }}
            />
          ))}
        </div>
      </Field>
      <Field label="Type">
        <div className="flex flex-wrap gap-2">
          {(Object.keys(KINDS) as EventKind[]).map((k) => (
            <button
              type="button"
              key={k}
              onClick={() => setKind(k)}
              className={`flex items-center gap-2 rounded-full border-[1.5px] px-3.5 py-1.5 text-sm font-bold ${kind === k ? "border-accent bg-soft text-accent-ink" : "border-line text-muted"}`}
            >
              <span className="size-2.5 rounded-full" style={{ background: KINDS[k].dot }} />
              {KINDS[k].label}
            </button>
          ))}
        </div>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date">
          <input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} required />
        </Field>
        <Field label="Time">
          <input type="time" className="input" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
      </div>
      <Field label="Note (optional)">
        <textarea className="input min-h-20" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Chapters 4 to 7, bring a calculator" maxLength={500} />
      </Field>
      {error && <p className="text-sm font-semibold text-red-500">{error}</p>}
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
        <button className="btn btn-primary" disabled={busy}>{busy ? "Saving..." : event?.id ? "Save" : "Add to schedule"}</button>
      </div>
    </form>
  );
}

function EventRow({ ev, onOpen }: { ev: StudyEvent; onOpen: (e: StudyEvent) => void }) {
  const members = useMembers();
  const c = useEventColor()(ev);
  const who = members.get(ev.owner_id);
  const d = daysUntil(ev.starts_at);
  return (
    <button onClick={() => onOpen(ev)} className="flex w-full items-center gap-3 rounded-2xl p-2.5 text-left transition hover:bg-softer">
      <div className={`grid size-12 shrink-0 place-items-center rounded-2xl ${c ? "" : KINDS[ev.kind].bg}`} style={c ? tint(c, 28) : undefined}>
        <div className="text-center leading-none">
          <div className="text-[10px] font-bold uppercase text-muted">{new Date(ev.starts_at).toLocaleDateString(undefined, { month: "short" })}</div>
          <div className="font-display text-lg font-bold">{new Date(ev.starts_at).getDate()}</div>
        </div>
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{ev.title}</p>
        <p className="truncate text-sm text-muted">
          {ev.subject ? `${ev.subject} · ` : ""}{KINDS[ev.kind].label} · {timeOf(ev.starts_at)}
          {who && ` · by ${who.display_name?.split(" ")[0] ?? "a friend"}`}
        </p>
      </div>
      {ev.kind === "exam" && d >= 0 && (
        <span className="shrink-0 rounded-full bg-peach px-2.5 py-1 text-xs font-bold">{d === 0 ? "Today" : `${d}d left`}</span>
      )}
    </button>
  );
}

export default function Schedule() {
  const { session } = useMe();
  const { roomId } = useRooms();
  const members = useMembers();
  const [cursor, setCursor] = useState(() => {
    const d = new Date();
    return new Date(d.getFullYear(), d.getMonth(), 1);
  });
  const [picked, setPicked] = useState<Date | null>(null);
  const [editing, setEditing] = useState<{ ev: Partial<StudyEvent> | null; day: Date | null } | null>(null);
  const [viewing, setViewing] = useState<StudyEvent | null>(null);

  // grid starts on the Monday on/before the 1st, 6 weeks long
  const gridStart = useMemo(() => {
    const d = new Date(cursor);
    d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
    return d;
  }, [cursor]);
  const gridEnd = useMemo(() => {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + 42);
    return d;
  }, [gridStart]);
  const today = useMemo(() => {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }, []);

  const subs = useSubjects();
  const evColor = useEventColor();
  const [scope, setScope] = useScope();
  const rawMonth = useEvents(gridStart, gridEnd, roomId);
  const rawUpcoming = useEvents(today, null, roomId);
  const inScope = (e: StudyEvent) => scope === "all" || !subs.hasMine || !e.subject || subs.isMine(e.subject) || e.owner_id === session.user.id;
  const month = { ...rawMonth, rows: rawMonth.rows.filter(inScope) };
  const upcoming = { ...rawUpcoming, rows: rawUpcoming.rows.filter(inScope) };

  const days = Array.from({ length: 42 }, (_, i) => {
    const d = new Date(gridStart);
    d.setDate(d.getDate() + i);
    return d;
  });
  const dayEvents = picked ? month.rows.filter((e) => sameDay(new Date(e.starts_at), picked)) : [];
  const exams = upcoming.rows.filter((e) => e.kind === "exam").slice(0, 3);

  const openById = useCallback(async (id: number) => {
    const { data } = await supabase.from("events").select("*").eq("id", id).maybeSingle();
    if (!data) return;
    const ev = data as StudyEvent;
    const d = new Date(ev.starts_at);
    setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
    setPicked(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    setViewing(ev);
  }, []);
  useOpenParam(true, openById);

  async function remove(ev: StudyEvent) {
    if (!confirm(`Delete "${ev.title}"?`)) return;
    await supabase.from("events").delete().eq("id", ev.id);
    setViewing(null);
  }

  const owner = viewing ? members.get(viewing.owner_id) : null;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <PageHeader
        title="Schedule"
        subtitle="Exams, deadlines and study dates for everyone in the room."
        action={
          <button className="btn btn-primary" onClick={() => setEditing({ ev: null, day: picked })}>
            <Icon name="plus" size={18} /> Add event
          </button>
        }
      />

      <ScopeToggle scope={scope} onChange={setScope} hasMine={subs.hasMine} />

      {exams.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-3">
          {exams.map((e) => {
            const d = daysUntil(e.starts_at);
            return (
              <button key={e.id} onClick={() => setViewing(e)} className="card flex items-center gap-4 bg-peach p-4 text-left">
                <div className="text-center">
                  <div className="font-display text-4xl font-bold leading-none">{d}</div>
                  <div className="text-xs font-bold text-muted">{d === 1 ? "DAY" : "DAYS"}</div>
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold tracking-widest text-muted">EXAM</p>
                  <p className="truncate font-display text-lg font-bold">{e.title}</p>
                  <p className="text-sm text-muted">{whenLabel(e.starts_at)}</p>
                </div>
              </button>
            );
          })}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <section className="card p-4 sm:p-6">
          <div className="mb-4 flex items-center justify-between">
            <button className="grid size-10 place-items-center rounded-full hover:bg-softer" aria-label="Previous month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}>
              <Icon name="chevLeft" />
            </button>
            <div className="text-center">
              <h2 className="font-display text-2xl font-bold">{cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}</h2>
              {!(cursor.getMonth() === today.getMonth() && cursor.getFullYear() === today.getFullYear()) && (
                <button className="text-xs font-bold text-accent-ink" onClick={() => setCursor(new Date(today.getFullYear(), today.getMonth(), 1))}>Back to today</button>
              )}
            </div>
            <button className="grid size-10 place-items-center rounded-full hover:bg-softer" aria-label="Next month" onClick={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}>
              <Icon name="chevRight" />
            </button>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-bold text-muted">
            {WEEKDAYS.map((w) => <div key={w} className="py-1">{w}</div>)}
          </div>
          <div className="grid grid-cols-7 gap-1">
            {days.map((d) => {
              const evs = month.rows.filter((e) => sameDay(new Date(e.starts_at), d));
              const isToday = sameDay(d, today);
              const isPicked = picked && sameDay(d, picked);
              const out = d.getMonth() !== cursor.getMonth();
              return (
                <button
                  key={d.toISOString()}
                  onClick={() => setPicked(d)}
                  onDoubleClick={() => setEditing({ ev: null, day: d })}
                  className={`flex min-h-16 flex-col items-stretch rounded-xl border-[1.5px] p-1 text-left transition sm:min-h-24 sm:p-1.5 ${
                    isPicked ? "border-accent bg-soft" : "border-transparent hover:bg-softer"
                  } ${out ? "opacity-40" : ""}`}
                >
                  <span className={`grid size-6 place-items-center self-start rounded-full text-xs font-bold ${isToday ? "bg-accent text-on-accent" : ""}`}>{d.getDate()}</span>
                  <span className="mt-0.5 hidden space-y-0.5 sm:block">
                    {evs.slice(0, 2).map((e) => (
                      <span
                        key={e.id}
                        className={`block truncate rounded-md px-1.5 py-0.5 text-[11px] font-semibold ${evColor(e) ? "" : KINDS[e.kind].bg}`}
                        style={evColor(e) ? { ...tint(evColor(e)!, 26), boxShadow: `inset 3px 0 0 ${evColor(e)}` } : undefined}
                      >
                        {e.title}
                      </span>
                    ))}
                    {evs.length > 2 && <span className="block px-1 text-[11px] font-bold text-muted">+{evs.length - 2} more</span>}
                  </span>
                  <span className="mt-1 flex flex-wrap justify-center gap-0.5 sm:hidden">
                    {evs.slice(0, 3).map((e) => <span key={e.id} className="size-1.5 rounded-full" style={{ background: evColor(e) ?? KINDS[e.kind].dot }} />)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <aside className="space-y-6">
          {picked && (
            <section className="card p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-bold">{picked.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}</h2>
                <button className="grid size-8 place-items-center rounded-full bg-softer text-accent-ink" aria-label="Add on this day" onClick={() => setEditing({ ev: null, day: picked })}>
                  <Icon name="plus" size={16} />
                </button>
              </div>
              <div className="mt-2">
                {dayEvents.length ? dayEvents.map((e) => <EventRow key={e.id} ev={e} onOpen={setViewing} />) : <p className="py-2 text-sm text-muted">Nothing planned. Free day!</p>}
              </div>
            </section>
          )}
          <section className="card p-5">
            <h2 className="font-display text-lg font-bold">Coming up</h2>
            <div className="mt-2">
              {upcoming.rows.slice(0, 8).map((e) => <EventRow key={e.id} ev={e} onOpen={setViewing} />)}
              {!upcoming.loading && upcoming.rows.length === 0 && <p className="py-2 text-sm text-muted">Nothing on the calendar yet.</p>}
            </div>
          </section>
        </aside>
      </div>

      {!month.loading && upcoming.rows.length === 0 && month.rows.length === 0 && (
        <Empty
          title="The calendar is empty"
          text="Add your exam dates and study sessions so everyone knows what's coming."
          action={<button className="btn btn-primary" onClick={() => setEditing({ ev: null, day: null })}>Add the first one</button>}
        />
      )}

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.ev?.id ? "Edit event" : "New event"}>
        {editing && <EventEditor event={editing.ev} day={editing.day} onClose={() => setEditing(null)} />}
      </Modal>

      <Modal open={!!viewing} onClose={() => setViewing(null)} title={viewing?.title ?? ""}>
        {viewing && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className={`rounded-full px-3 py-1 text-sm font-bold ${KINDS[viewing.kind].bg}`}>{KINDS[viewing.kind].label}</span>
              <SubjectTag subject={viewing.subject} />
              <span className="text-sm font-semibold text-muted">
                {new Date(viewing.starts_at).toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })} at {timeOf(viewing.starts_at)}
              </span>
            </div>
            {viewing.note && <p className="whitespace-pre-wrap rounded-2xl bg-softer p-4">{viewing.note}</p>}
            {owner && (
              <div className="flex items-center gap-2 text-sm text-muted">
                <Avatar name={owner.display_name || "?"} url={owner.avatar_url} emoji={owner.avatar_emoji} accent={owner.accent} size={26} />
                Added by {owner.display_name || "a friend"}
              </div>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <ShareButton className="mr-auto" card={{ kind: "event", id: viewing.id, title: viewing.title, sub: `${KINDS[viewing.kind].label} · ${new Date(viewing.starts_at).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" })}, ${timeOf(viewing.starts_at)}` }} />
            {viewing.owner_id === session.user.id && (
              <>
                <button className="btn btn-ghost text-red-500" onClick={() => remove(viewing)}><Icon name="trash" size={18} /> Delete</button>
                <button className="btn btn-primary" onClick={() => { setEditing({ ev: viewing, day: null }); setViewing(null); }}>Edit</button>
              </>
            )}
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
