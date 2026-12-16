"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { ShareButton, useOpenParam } from "@/components/Share";
import { PrivateTag, ShareWithRoom, Visibility, roomScope } from "@/components/Rooms";
import { getRoomId, useRooms } from "@/lib/room";
import { AiBox, SubjectPicker, Empty, Field, Loading, Modal, PageHeader, ScopeToggle, SearchBox, SubjectTag, timeAgo } from "@/components/ui";
import { aiGenerate, saveDraft } from "@/lib/ai";
import { createQuiz } from "@/lib/study";
import { useMembers } from "@/lib/data";
import { ensureSubject, useScope, useSubjects } from "@/lib/subjects";
import { fetchLinkedPdf, linkLabel, linkService, linkedPdfText, parseLink } from "@/lib/linkedPdf";
import { supabase } from "@/lib/supabase";

type Note = {
  id: number;
  author_id: string;
  /** null = only the writer can see it */
  room_id: string | null;
  title: string;
  subject: string | null;
  body: string;
  /** Old uploads to the "notes" bucket. Still readable; new notes use file_url instead. */
  file_path: string | null;
  file_name: string | null;
  /** Share link to a file kept elsewhere (Google Drive, OneDrive, Dropbox). */
  file_url: string | null;
  created_at: string;
  updated_at: string;
};

const isReadable = (name: string | null | undefined) => !!name && /\.(pdf|txt)$/i.test(name);

/** Text from a note's old uploaded PDF/.txt (downloaded from storage). */
async function storedFileText(path: string, name: string) {
  const { data, error } = await supabase.storage.from("notes").download(path);
  if (error || !data) throw new Error("Couldn't open the attached file.");
  const { extractText } = await import("@/lib/pdf");
  return extractText(data, name);
}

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

type LinkCheck =
  | { state: "idle" }
  | { state: "checking" }
  | { state: "ok"; name: string; pages: number }
  | { state: "bad"; msg: string };

/** Reads the PDF behind a link a moment after it's pasted, so people know right away if the AI can read it. */
function useLinkCheck(link: string): LinkCheck {
  const [check, setCheck] = useState<LinkCheck>({ state: "idle" });
  useEffect(() => {
    const url = parseLink(link) ? link.trim() : "";
    let live = true;
    const t = setTimeout(async () => {
      if (!url) return setCheck({ state: "idle" });
      setCheck({ state: "checking" });
      try {
        const r = await linkedPdfText(url);
        if (live) setCheck({ state: "ok", name: r.name, pages: r.pages });
      } catch (e) {
        if (live) setCheck({ state: "bad", msg: e instanceof Error ? e.message : "Couldn't read that link." });
      }
    }, url ? 500 : 0);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [link]);
  return check;
}

/** A linked file in the note viewer. Opens the original share link. */
function LinkedFile({ url, name }: { url: string; name: string | null }) {
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-softer px-4 py-3 text-left font-semibold hover:bg-soft">
      <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-surface text-accent-ink"><Icon name="link" size={18} /></span>
      <span className="min-w-0 flex-1">
        <span className="block truncate">{name || linkLabel(url)}</span>
        <span className="block truncate text-xs font-semibold text-muted">{linkService(url) === "Link" ? parseLink(url)?.hostname : linkService(url)}</span>
      </span>
      <span className="text-sm text-accent-ink">Open</span>
    </a>
  );
}

function Editor({ note, onSaved, onClose }: { note: Partial<Note> | null; onSaved: () => void; onClose: () => void }) {
  const [title, setTitle] = useState(note?.title ?? "");
  const [subject, setSubject] = useState(note?.subject ?? "");
  const [body, setBody] = useState(note?.body ?? "");
  const [link, setLink] = useState(note?.file_url ?? "");
  const [removeOld, setRemoveOld] = useState(false);
  const [isPrivate, setPrivate] = useState(note?.id ? note.room_id == null : false);
  const [ai, setAi] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiInfo, setAiInfo] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const check = useLinkCheck(link);
  const hasLink = !!link.trim();
  const linkOk = !!parseLink(link);
  // an old upload (from before links) stays until the writer deletes it or swaps in a link
  const oldUpload = !!note?.file_path && !note?.file_url && !removeOld && !hasLink;
  const readable = hasLink ? check.state === "ok" : oldUpload && isReadable(note?.file_name);

  async function notesFromFile() {
    setAiBusy(true);
    setError("");
    setAiInfo("");
    try {
      const r = hasLink ? await linkedPdfText(link.trim()) : await storedFileText(note!.file_path!, note!.file_name!);
      const out = await aiGenerate("notes", r.text);
      setBody((b) => (b.trim() ? b.trimEnd() + "\n\n" : "") + out.body);
      if (!title.trim() && out.title) setTitle(out.title);
      if (r.usedPages < r.pages) setAiInfo(`Used pages 1 to ${r.usedPages} of ${r.pages}. For the rest, make another note.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
    }
    setAiBusy(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (hasLink && !linkOk) return setError("That doesn't look like a link. Paste the full share link that starts with https://");
    setBusy(true);
    const url = hasLink ? link.trim() : null;
    let file_name: string | null = null;
    if (url) {
      // use the real file name when the link reader found one
      const named = check.state === "ok" && check.name ? check.name : await fetchLinkedPdf(url).then((r) => r.name).catch(() => "");
      file_name = (named || linkLabel(url)).slice(0, 200);
    }
    const dropOld = !!note?.file_path && (removeOld || !!url);
    const row = {
      title: title.trim(),
      subject: await ensureSubject(subject),
      body,
      file_url: url,
      file_name: url ? file_name : dropOld ? null : note?.file_name ?? null,
      file_path: dropOld ? null : note?.file_path ?? null,
      room_id: isPrivate ? null : getRoomId(),
    };
    const res = note?.id
      ? await supabase.from("notes").update({ ...row, updated_at: new Date().toISOString() }).eq("id", note.id)
      : await supabase.from("notes").insert(row);
    if (res.error) {
      setBusy(false);
      return setError(res.error.message);
    }
    if (dropOld) await supabase.storage.from("notes").remove([note!.file_path!]);
    onSaved();
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Field label="Title">
        <input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} required className="input" placeholder="Cell division summary" autoFocus />
      </Field>
      <Field label="Subject">
        <SubjectPicker value={subject} onChange={setSubject} />
      </Field>
      <Visibility isPrivate={isPrivate} onChange={setPrivate} />
      {ai ? (
        <AiBox
          label="Turn messy text into clean notes"
          onClose={() => setAi(false)}
          onGenerate={async (text) => {
            const r = await aiGenerate("notes", text);
            setBody((b) => (b.trim() ? b.trimEnd() + "\n\n" : "") + r.body);
            if (!title.trim() && r.title) setTitle(r.title);
            setAi(false);
          }}
        />
      ) : (
        <button type="button" onClick={() => setAi(true)} className="btn btn-ghost w-full py-2"><Icon name="sparkle" size={16} /> Write notes with AI</button>
      )}
      <Field label="Note">
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={50000} rows={10} className="input min-h-48 resize-y leading-relaxed" placeholder="Write your notes here. Links will be clickable." />
      </Field>
      <Field label="Link to a file" hint="Paste a share link from Google Drive, OneDrive or Dropbox, set to “Anyone with the link”. The AI can read PDFs and Google Docs.">
        {oldUpload ? (
          <div className="mb-2 flex items-center gap-2 rounded-2xl bg-softer px-3 py-2 text-sm">
            <Icon name="notes" size={16} />
            <span className="min-w-0 flex-1 truncate font-semibold">{note!.file_name}</span>
            <span className="hidden shrink-0 text-xs text-muted sm:inline">uploaded file</span>
            <button type="button" onClick={() => setRemoveOld(true)} className="inline-flex items-center gap-1 text-xs font-bold text-red-500"><Icon name="trash" size={14} /> Delete file</button>
          </div>
        ) : removeOld ? (
          <div className="mb-2 flex items-center gap-2 rounded-2xl bg-peach px-3 py-2 text-sm">
            <Icon name="trash" size={16} />
            <span className="min-w-0 flex-1 truncate font-semibold">{note!.file_name} will be deleted when you save</span>
            <button type="button" onClick={() => setRemoveOld(false)} className="text-xs font-bold underline">Undo</button>
          </div>
        ) : null}
        <div className="relative">
          <span className="pointer-events-none absolute inset-y-0 left-3 grid place-items-center text-muted"><Icon name="link" size={17} /></span>
          <input
            type="url"
            inputMode="url"
            value={link}
            onChange={(e) => setLink(e.target.value)}
            maxLength={2000}
            className="input pl-10 pr-10"
            placeholder="https://drive.google.com/file/d/..."
            aria-label="Link to a file"
          />
          {hasLink && (
            <button type="button" onClick={() => setLink("")} className="absolute inset-y-0 right-2 my-auto grid size-7 place-items-center rounded-full text-muted hover:bg-soft" aria-label="Clear link"><Icon name="close" size={14} /></button>
          )}
        </div>
        {hasLink && note?.file_path && !note.file_url && !removeOld && (
          <p className="mt-1.5 text-xs font-semibold text-muted">The uploaded file {note.file_name} will be deleted when you save, to free up space.</p>
        )}
        {check.state === "checking" && (
          <p className="mt-2 flex items-center gap-2 text-xs font-semibold text-muted"><span className="size-3 animate-spin rounded-full border-2 border-accent border-t-transparent" /> Checking the link...</p>
        )}
        {check.state === "ok" && (
          <p className="mt-2 flex items-center gap-2 rounded-xl bg-mint px-3 py-2 text-xs font-semibold">
            <Icon name="check" size={14} />
            <span className="min-w-0 break-words">{check.name || `${linkService(link)} PDF`} · {check.pages} page{check.pages === 1 ? "" : "s"} · the AI can read it</span>
          </p>
        )}
        {check.state === "bad" && (
          <p className="mt-2 rounded-xl bg-peach px-3 py-2 text-xs font-semibold">
            {check.msg} <span className="font-normal">You can still save the link.</span>
          </p>
        )}
      </Field>
      {readable && (
        <div>
          <button type="button" onClick={notesFromFile} disabled={aiBusy} className="btn btn-ghost w-full py-2 disabled:opacity-50">
            <Icon name="sparkle" size={16} /> {aiBusy ? "Reading the PDF and writing notes..." : "Write the note from this PDF"}
          </button>
          {aiInfo && <p className="mt-1.5 text-xs font-semibold text-muted">{aiInfo}</p>}
        </div>
      )}
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex justify-end gap-2 pt-2">
        <button type="button" onClick={onClose} className="btn btn-ghost">Cancel</button>
        <button disabled={busy || !title.trim()} className="btn btn-primary disabled:opacity-60">{busy ? "Saving..." : "Save note"}</button>
      </div>
    </form>
  );
}

/** AI shortcuts under a note: turn it into flashcards or a quiz. */
function StudyFromNote({ note }: { note: Note }) {
  const router = useRouter();
  const [busy, setBusy] = useState<"" | "flashcards" | "quiz">("");
  const [error, setError] = useState("");
  async function make(kind: "flashcards" | "quiz") {
    setBusy(kind);
    setError("");
    try {
      let text = `${note.title}\n\n${note.body}`;
      if (note.file_url) {
        const f = await linkedPdfText(note.file_url);
        text += "\n\n" + f.text;
      } else if (note.file_path && isReadable(note.file_name)) {
        const f = await storedFileText(note.file_path, note.file_name!);
        text += "\n\n" + f.text;
      }
      if (kind === "quiz") {
        // one tap: write the quiz, save it for the room, and start it
        const r = await aiGenerate("quiz", text, 8);
        const id = await createQuiz(r.title || note.title, note.subject, r.questions);
        router.push(`/quizzes?open=${id}`);
        return;
      }
      const r = await aiGenerate("flashcards", text, 12);
      saveDraft(kind, { ...r, title: r.title || note.title }, note.subject);
      router.push("/flashcards");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong.");
      setBusy("");
    }
  }
  return (
    <div className="mt-6 rounded-2xl bg-softer p-4">
      <p className="flex items-center gap-1.5 text-sm font-bold text-accent-ink"><Icon name="sparkle" size={16} /> Study this note with AI</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <button onClick={() => make("quiz")} disabled={!!busy} className="btn btn-primary py-2 disabled:opacity-50"><Icon name="quiz" size={16} /> {busy === "quiz" ? "Writing your quiz..." : "Turn into a quiz"}</button>
        <button onClick={() => make("flashcards")} disabled={!!busy} className="btn btn-ghost bg-surface py-2 disabled:opacity-50"><Icon name="cards" size={16} /> {busy === "flashcards" ? "Making cards..." : "Make flashcards"}</button>
      </div>
      <p className="mt-2 text-xs text-muted">
        Uses the note{note.file_url ? " and the linked PDF" : note.file_path && isReadable(note.file_name) ? " and the attached file" : ""}. The quiz is saved for your room and starts right away (you can edit it later from Quizzes). Flashcards open in the editor first.
      </p>
      {error && <p className="mt-2 rounded-xl bg-peach p-2.5 text-sm font-semibold">{error}</p>}
    </div>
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

  const { roomId, room } = useRooms();
  const me = session.user.id;
  const load = useCallback(async () => {
    if (!roomId) return;
    const { data } = await supabase.from("notes").select("*").or(roomScope(roomId, "author_id", me)).order("updated_at", { ascending: false }).limit(500);
    setNotes((data as Note[]) ?? []);
  }, [roomId, me]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load();
  }, [load]);

  const subs = useSubjects();
  const [scope, setScope] = useScope();
  const inScope = (n: Note) => scope === "all" || !subs.hasMine || !n.subject || subs.isMine(n.subject) || n.author_id === session.user.id;
  const subjects = useMemo(() => [...new Set((notes ?? []).filter(inScope).map((n) => n.subject).filter(Boolean) as string[])].sort(), [notes, scope, subs]); // eslint-disable-line react-hooks/exhaustive-deps
  const shown = (notes ?? []).filter((n) => {
    if (!inScope(n)) return false;
    if (subject && n.subject !== subject) return false;
    const t = q.trim().toLowerCase();
    return !t || n.title.toLowerCase().includes(t) || n.body.toLowerCase().includes(t) || (n.subject ?? "").toLowerCase().includes(t);
  });

  async function removeFileOf(n: Note) {
    const msg = n.file_url ? "Remove the link from this note? Your file stays where it is." : `Delete the file "${n.file_name}"? The note itself stays.`;
    if (!confirm(msg)) return;
    const { error } = await supabase.from("notes").update({ file_path: null, file_name: null, file_url: null, updated_at: new Date().toISOString() }).eq("id", n.id);
    if (error) return alert("Couldn't remove it: " + error.message);
    if (n.file_path) await supabase.storage.from("notes").remove([n.file_path]);
    setViewing({ ...n, file_path: null, file_name: null, file_url: null });
    load();
  }

  async function remove(n: Note) {
    await supabase.from("notes").delete().eq("id", n.id);
    if (n.file_path) await supabase.storage.from("notes").remove([n.file_path]);
    setViewing(null);
    setConfirmDel(false);
    load();
  }

  const author = (id: string) => members.get(id);
  const openById = useCallback((id: number) => {
    const n = notes?.find((x) => x.id === id);
    if (n) setViewing(n);
  }, [notes]);
  useOpenParam(notes !== null, openById);

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Shared notes"
        subtitle={`Everyone in ${room?.name ?? "your room"} can read these, unless you keep a note just for you. Only the writer can edit.`}
        action={<button onClick={() => setEditing({})} className="btn btn-primary"><Icon name="notes" size={18} /> New note</button>}
      />

      {notes === null ? (
        <Loading />
      ) : notes.length === 0 ? (
        <Empty title="No notes yet" text="Share your first summary, reviewer or class notes with your room." action={<button onClick={() => setEditing({})} className="btn btn-primary">Write a note</button>} />
      ) : (
        <>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="sm:w-80"><SearchBox value={q} onChange={setQ} placeholder="Search notes" /></div>
            <ScopeToggle scope={scope} onChange={(s) => { setScope(s); setSubject(null); }} hasMine={subs.hasMine} />
            <div className="flex flex-wrap gap-1.5">
              <button onClick={() => setSubject(null)} className={`rounded-full px-3 py-1 text-sm font-bold ${subject === null ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}>All</button>
              {subjects.map((s) => (
                <button key={s} onClick={() => setSubject(s === subject ? null : s)} className={`rounded-full px-3 py-1 text-sm font-bold ${subject === s ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}>{s}</button>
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
                    <span className="flex shrink-0 items-center gap-1.5">
                      {n.room_id == null && <PrivateTag />}
                      {(n.file_url || n.file_name) && <span className="text-muted" title={n.file_name || linkLabel(n.file_url!)}><Icon name="link" size={16} /></span>}
                    </span>
                  </div>
                  <p className="mt-2 line-clamp-2 font-display text-lg font-bold">{n.title}</p>
                  <p className="mt-1 line-clamp-3 flex-1 whitespace-pre-line text-sm text-muted">{n.body || (n.file_url ? `Linked: ${n.file_name || linkLabel(n.file_url)}` : n.file_name ? `Attachment: ${n.file_name}` : "")}</p>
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
              {viewing.room_id == null ? (
                <>
                  <PrivateTag />
                  {viewing.author_id === me && <ShareWithRoom table="notes" id={viewing.id} onDone={() => { setViewing({ ...viewing, room_id: getRoomId() }); load(); }} className="ml-auto px-3 py-1.5 text-xs" />}
                </>
              ) : (
                <ShareButton className="ml-auto" card={{ kind: "note", id: viewing.id, title: viewing.title, sub: [viewing.subject, `by ${author(viewing.author_id)?.display_name || "Friend"}`].filter(Boolean).join(" · ") }} />
              )}
            </div>
            {viewing.file_url && <LinkedFile url={viewing.file_url} name={viewing.file_name} />}
            {viewing.file_path && !viewing.file_url && (
              <button onClick={() => openFile(viewing.file_path!)} className="mt-4 flex w-full items-center gap-3 rounded-2xl bg-softer px-4 py-3 text-left font-semibold hover:bg-soft">
                <Icon name="notes" />
                <span className="min-w-0 flex-1 truncate">{viewing.file_name}</span>
                <span className="text-sm text-accent-ink">Open</span>
              </button>
            )}
            {(viewing.file_path || viewing.file_url) && viewing.author_id === session.user.id && (
              <button onClick={() => removeFileOf(viewing)} className="mt-1.5 inline-flex items-center gap-1 px-1 text-xs font-bold text-red-500 hover:underline">
                <Icon name="trash" size={13} /> {viewing.file_url ? "Remove this link" : "Delete this file"}
              </button>
            )}
            {viewing.body && <div className="mt-5 whitespace-pre-wrap break-words leading-relaxed"><Linkified text={viewing.body} /></div>}
            {(viewing.body.trim().length >= 40 || !!viewing.file_url || (!!viewing.file_path && isReadable(viewing.file_name))) && <StudyFromNote note={viewing} />}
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
        {editing && <Editor note={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); load(); }} />}
      </Modal>
    </div>
  );
}
