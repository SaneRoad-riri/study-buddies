"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { Empty, Field, Loading, Modal, PageHeader, SearchBox, SubjectTag, timeAgo } from "@/components/ui";
import { useMembers } from "@/lib/data";
import { supabase } from "@/lib/supabase";

type Note = {
  id: number;
  author_id: string;
  title: string;
  subject: string | null;
  body: string;
  file_path: string | null;
  file_name: string | null;
  created_at: string;
  updated_at: string;
};

const MAX_MB = 10;

function Linkified({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s]+)/g);
  return (
    <>
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a key={i} href={p} target="_blank" rel="noopener noreferrer" className="font-semibold text-accent-ink underline break-all">{p}</a>
        ) : (
          <span key={i}>{p}</span>
        ),
      )}
    </>
  );
}

async function openFile(path: string) {
  const { data, error } = await supabase.storage.from("notes").createSignedUrl(path, 60 * 10);
  if (data?.signedUrl) window.open(data.signedUrl, "_blank", "noopener");
  else alert("Couldn't open the file: " + (error?.message ?? "unknown error"));
}

function Editor({ note, subjects, onSaved, onClose }: { note: Partial<Note> | null; subjects: string[]; onSaved: () => void; onClose: () => void }) {
  const { session } = useMe();
  const [title, setTitle] = useState(note?.title ?? "");
  const [subject, setSubject] = useState(note?.subject ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [file, setFile] = useState<File | null>(null);
  const [removeFile, setRemoveFile] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (file && file.size > MAX_MB * 1024 * 1024) return setError(`Files can be up to ${MAX_MB} MB.`);
    setBusy(true);
    let file_path = removeFile ? null : note?.file_path ?? null;
    let file_name = removeFile ? null : note?.file_name ?? null;
    if (file) {
      const safe = file.name.replace(/[^\w.\-]+/g, "_").slice(-80);
      const path = `${session.user.id}/${Date.now()}-${safe}`;
      const up = await supabase.storage.from("notes").upload(path, file, { contentType: file.type || undefined });
      if (up.error) {
        setBusy(false);
        return setError("Upload failed: " + up.error.message);
      }
      file_path = path;
      file_name = file.name;
    }
    const old = note?.file_path;
    const row = { title: title.trim(), subject: subject.trim() || null, body, file_path, file_name };
    const res = note?.id
      ? await supabase.from("notes").update({ ...row, updated_at: new Date().toISOString() }).eq("id", note.id)
      : await supabase.from("notes").insert(row);
    if (res.error) {
      setBusy(false);
      return setError(res.error.message);
    }
    if (old && old !== file_path) await supabase.storage.from("notes").remove([old]);
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="Title">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required className="input" placeholder="Cell division summary" autoFocus />
      </Field>
      <Field label="Subject">
        <input value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={60} list="note-subjects" className="input" placeholder="Biology" />
        <datalist id="note-subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
      </Field>
      <Field label="Note">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={50000} rows={10} className="input min-h-48 resize-y leading-relaxed" placeholder="Write your notes here. Links will be clickable." />
      </Field>
      <Field label="Attachment" hint={`PDF, image, Word or PowerPoint. Up to ${MAX_MB} MB.`}>
        {note?.file_name && !removeFile && !file ? (
          <div className="flex items-center gap-2 rounded-2xl bg-softer px-3 py-2 text-sm">
            <Icon name="notes" size={16} />
            <span className="min-w-0 flex-1 truncate font-semibold">{note.file_name}</span>
            <button type="button" onClick={() => setRemoveFile(true)} className="text-xs font-bold text-muted underline">Remove</button>
          </div>
        ) : (
          <input
            type="file"
            accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.doc,.docx,.ppt,.pptx,.txt"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            className="block w-full text-sm file:mr-3 file:rounded-full file:border-0 file:bg-softer file:px-4 file:py-2 file:font-bold file:text-accent-ink"
          />
        )}
      </Field>
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
        <button disabled={busy || !title.trim()} className="btn btn-primary disabled:opacity-60">{busy ? "Saving..." : "Save note"}</button>
      </div>
    </form>
  );
}

export default function NotesPage() {
  const { session } = useMe();
  const members = useMembers();
  const [notes, setNotes] = useState<Note[] | null>(null);
  const [q, setQ] = useState("");
  const [subject, setSubject] = useState<string | null>(null);
  const [viewing, setViewing] = useState<Note | null>(null);
  const [editing, setEditing] = useState<Partial<Note> | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);

  const load = useCallback(async () => {
    const { data } = await supabase.from("notes").select("*").order("updated_at", { ascending: false }).limit(500);
    setNotes((data as Note[]) ?? []);
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const subjects = useMemo(() => [...new Set((notes ?? []).map((n) => n.subject).filter(Boolean) as string[])].sort(), [notes]);
  const shown = (notes ?? []).filter((n) => {
    if (subject && n.subject !== subject) return false;
    const t = q.trim().toLowerCase();
    return !t || n.title.toLowerCase().includes(t) || n.body.toLowerCase().includes(t) || (n.subject ?? "").toLowerCase().includes(t);
  });

  async function remove(n: Note) {
    await supabase.from("notes").delete().eq("id", n.id);
    if (n.file_path) await supabase.storage.from("notes").remove([n.file_path]);
    setViewing(null);
    setConfirmDel(false);
    load();
  }

  const author = (id: string) => members.get(id);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Shared notes"
        subtitle="Everyone in the squad can read these. Only the writer can edit."
        action={<button onClick={() => setEditing({})} className="btn btn-primary"><Icon name="notes" size={18} /> New note</button>}
      />

      {notes === null ? (
        <Loading />
      ) : notes.length === 0 ? (
        <Empty title="No notes yet" text="Share your first summary, reviewer or class notes with the squad." action={<button onClick={() => setEditing({})} className="btn btn-primary">Write a note</button>} />
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="sm:w-80"><SearchBox value={q} onChange={setQ} placeholder="Search notes" /></div>
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setSubject(null)} className={`rounded-full px-3 py-1 text-sm font-bold ${subject === null ? "bg-accent text-white" : "bg-softer text-accent-ink"}`}>All</button>
              {subjects.map((s) => (
                <button key={s} onClick={() => setSubject(s === subject ? null : s)} className={`rounded-full px-3 py-1 text-sm font-bold ${subject === s ? "bg-accent text-white" : "bg-softer text-accent-ink"}`}>{s}</button>
              ))}
            </div>
          </div>

          {shown.length === 0 && <p className="mt-8 text-center text-muted">No notes match that search.</p>}
          <section className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shown.map((n) => {
              const a = author(n.author_id);
              return (
                <button key={n.id} onClick={() => setViewing(n)} className="card flex flex-col p-5 text-left transition hover:-translate-y-0.5 hover:border-accent">
                  <div className="flex items-start justify-between gap-2">
                    <SubjectTag subject={n.subject} />
                    {n.file_name && <span className="text-muted" title={n.file_name}><Icon name="link" size={16} /></span>}
                  </div>
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{n.title}</p>
                  <p className="mt-1 line-clamp-3 flex-1 whitespace-pre-line text-sm text-muted">{n.body || (n.file_name ? `Attachment: ${n.file_name}` : "")}</p>
                  <div className="mt-4 flex items-center gap-2 text-xs text-muted">
                    <Avatar name={a?.display_name || "?"} url={a?.avatar_url} emoji={a?.avatar_emoji} accent={a?.accent} size={22} />
                    <span className="truncate font-semibold">{a?.display_name || "Friend"}</span>
                    <span className="ml-auto shrink-0">{timeAgo(n.updated_at)}</span>
                  </div>
                </button>
              );
            })}
          </section>
        </>
      )}

      <Modal open={!!viewing} onClose={() => { setViewing(null); setConfirmDel(false); }} title={viewing?.title ?? ""} wide>
        {viewing && (
          <div>
            <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
              <SubjectTag subject={viewing.subject} />
              <span>by {author(viewing.author_id)?.display_name || "Friend"} · {timeAgo(viewing.updated_at)}</span>
            </div>
            {viewing.file_path && (
              <button onClick={() => openFile(viewing.file_path!)} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-softer px-4 py-3 text-left font-semibold hover:bg-soft">
                <Icon name="notes" />
                <span className="min-w-0 flex-1 truncate">{viewing.file_name}</span>
                <span className="text-sm text-accent-ink">Open</span>
              </button>
            )}
            {viewing.body && <div className="mt-5 whitespace-pre-wrap break-words leading-relaxed"><Linkified text={viewing.body} /></div>}
            {viewing.author_id === session.user.id && (
              <div className="mt-8 flex flex-wrap justify-end gap-2 border-t-[1.5px] border-line pt-4">
                {confirmDel ? (
                  <>
                    <span className="self-center text-sm font-semibold">Delete this note for everyone?</span>
                    <button onClick={() => setConfirmDel(false)} className="btn btn-ghost py-2">Keep</button>
                    <button onClick={() => remove(viewing)} className="btn py-2 bg-red-500 text-white">Delete</button>
                  </>
                ) : (
                  <>
                    <button onClick={() => setConfirmDel(true)} className="btn btn-ghost py-2">Delete</button>
                    <button onClick={() => { setEditing(viewing); setViewing(null); }} className="btn btn-primary py-2">Edit</button>
                  </>
                )}
              </div>
            )}
          </div>
        )}
      </Modal>

      <Modal open={!!editing} onClose={() => setEditing(null)} title={editing?.id ? "Edit note" : "New note"} wide>
        {editing && <Editor note={editing} subjects={subjects} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      </Modal>
    </div>
  );
}
