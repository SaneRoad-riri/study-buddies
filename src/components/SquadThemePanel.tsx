"use client";

import { useEffect, useRef, useState } from "react";
import { useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { QuoteBanner } from "@/components/QuoteBanner";
import { PageHeader } from "@/components/ui";
import { musicState, onMusicChange, loadPrefs, playTrack, TRACKS, toggleMusic } from "@/lib/sound";
import {
  BUCKET,
  LIMITS,
  type Media,
  STARTER_QUOTES,
  type SiteTheme,
  fileUrl,
  isVideo,
  setDevice,
  todaysQuote,
  useDevicePrefs,
  useSquadTheme,
} from "@/lib/squadTheme";
import { useMembers } from "@/lib/data";
import { useRooms } from "@/lib/room";
import { supabase } from "@/lib/supabase";

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(n < 1024 * 1024 ? 2 : 1)} MB`;

/** Pictures are shrunk to 1920px and saved as WebP so a background costs about 200-500 KB. */
async function shrinkImage(file: File): Promise<Blob> {
  const bmp = await createImageBitmap(file);
  const scale = Math.min(1, 1920 / Math.max(bmp.width, bmp.height));
  const w = Math.round(bmp.width * scale);
  const h = Math.round(bmp.height * scale);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d")!.drawImage(bmp, 0, 0, w, h);
  bmp.close();
  for (const q of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", q));
    if (blob && (blob.size <= LIMITS.image || q === 0.55)) return blob;
  }
  throw new Error("Couldn't shrink that picture.");
}

type Prepared = { blob: Blob; mime: string; ext: string };
async function prepare(file: File, kind: Media["kind"]): Promise<Prepared> {
  const t = file.type;
  if (kind === "music") {
    if (!/^audio\/(mpeg|mp3)$/.test(t) && !file.name.toLowerCase().endsWith(".mp3")) throw new Error("Music has to be an MP3 file.");
    if (file.size > LIMITS.music) throw new Error(`That song is ${mb(file.size)}. Songs can be up to ${mb(LIMITS.music)} (about 8 minutes at normal quality).`);
    return { blob: file, mime: "audio/mpeg", ext: "mp3" };
  }
  if (t === "image/gif") {
    if (file.size > LIMITS.gif) throw new Error(`That GIF is ${mb(file.size)}. GIFs can be up to ${mb(LIMITS.gif)}. A short MP4 loop of the same clip is usually 5 to 10 times smaller.`);
    return { blob: file, mime: t, ext: "gif" };
  }
  if (t === "video/mp4" || t === "video/webm") {
    if (file.size > LIMITS.video) throw new Error(`That video is ${mb(file.size)}. Looping videos can be up to ${mb(LIMITS.video)}. Try a shorter clip (5 to 15 seconds loops well).`);
    return { blob: file, mime: t, ext: t === "video/mp4" ? "mp4" : "webm" };
  }
  if (/^image\/(jpeg|png|webp|heic|heif|avif)$/.test(t)) {
    const blob = await shrinkImage(file);
    return { blob, mime: "image/webp", ext: "webp" };
  }
  throw new Error("Use a picture (JPG, PNG, WebP), a GIF, or a looping MP4/WebM video.");
}

function Toggle({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint: string }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl border-[1.5px] border-line p-3">
      <span>
        <span className="block font-bold">{label}</span>
        <span className="text-xs text-muted">{hint}</span>
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-5 shrink-0 accent-[var(--accent)]" />
    </label>
  );
}

/** What each friend can change for themselves. Shown in Profile and on the theme page. */
export function DeviceThemePrefs() {
  const device = useDevicePrefs();
  return (
    <section className="card p-6">
      <h2 className="font-display text-xl font-bold">Squad background and music</h2>
      <p className="mb-4 text-sm text-muted">Only for this phone or laptop. Turn these off to save data or battery.</p>
      <div className="space-y-2">
        <Toggle checked={device.wallpaper} onChange={(v) => setDevice({ wallpaper: v })} label="Show the squad background" hint="The picture or looping video behind the daily quote." />
        <Toggle checked={device.music} onChange={(v) => setDevice({ music: v })} label="Squad music" hint="Songs in Sounds and the play button on Home. Off stops the music right away." />
      </div>
    </section>
  );
}

function Uploader({ kind, onDone, label }: { kind: Media["kind"]; onDone: () => void; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const { media, roomId } = useSquadTheme();

  async function upload(files: FileList | null) {
    if (!files?.length) return;
    setError("");
    let used = media.reduce((a, m) => a + m.bytes, 0);
    for (const file of Array.from(files)) {
      try {
        setBusy(`Getting ${file.name} ready...`);
        const p = await prepare(file, kind);
        if (used + p.blob.size > LIMITS.total) throw new Error(`Theme storage is almost full (${mb(used)} of ${mb(LIMITS.total)}). Delete an old background or song first.`);
        used += p.blob.size;
        setBusy(`Uploading ${file.name} (${mb(p.blob.size)})...`);
        const path = `${roomId}/${kind}/${crypto.randomUUID()}.${p.ext}`;
        const up = await supabase.storage.from(BUCKET).upload(path, p.blob, { contentType: p.mime, cacheControl: "31536000" });
        if (up.error) throw new Error(up.error.message);
        const base = file.name.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim().slice(0, 80);
        const [title, artist] = kind === "music" && base.includes(" - ") ? base.split(" - ").reverse() : [base, ""];
        const ins = await supabase.from("theme_media").insert({ room_id: roomId, kind, path, mime: p.mime, bytes: p.blob.size, title: title.trim().slice(0, 80), artist: artist.trim().slice(0, 80) });
        if (ins.error) {
          await supabase.storage.from(BUCKET).remove([path]);
          throw new Error(ins.error.message);
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Upload failed.");
        break;
      }
    }
    setBusy("");
    if (input.current) input.current.value = "";
    onDone();
  }

  return (
    <div>
      <input
        ref={input}
        type="file"
        multiple
        hidden
        accept={kind === "music" ? "audio/mpeg,.mp3" : "image/jpeg,image/png,image/webp,image/gif,image/heic,video/mp4,video/webm"}
        onChange={(e) => upload(e.target.files)}
      />
      <button onClick={() => input.current?.click()} disabled={!!busy} className="btn btn-primary py-2.5 disabled:opacity-60">
        <Icon name="upload" size={17} /> {busy ? "Uploading..." : label}
      </button>
      {busy && <p className="mt-2 text-xs font-semibold text-muted">{busy}</p>}
      {error && <p className="mt-2 rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
    </div>
  );
}

function ConfirmDelete({ onDelete, label }: { onDelete: () => Promise<void>; label: string }) {
  const [ask, setAsk] = useState(false);
  if (!ask)
    return (
      <button onClick={() => setAsk(true)} className="grid size-8 place-items-center rounded-full text-muted transition hover:bg-peach hover:text-ink" aria-label={label} title={label}>
        <Icon name="trash" size={16} />
      </button>
    );
  return (
    <span className="flex items-center gap-1 text-xs font-bold">
      <button onClick={() => onDelete().then(() => setAsk(false))} className="rounded-full bg-[#d93a3a] px-2.5 py-1 text-white">Delete</button>
      <button onClick={() => setAsk(false)} className="rounded-full px-2 py-1 text-muted hover:bg-softer">Keep</button>
    </span>
  );
}

async function removeMedia(m: Media) {
  const { error } = await supabase.from("theme_media").delete().eq("id", m.id);
  if (!error) await supabase.storage.from(BUCKET).remove([m.path]);
}

function Backgrounds({ draft, setDraft }: { draft: SiteTheme; setDraft: (p: Partial<SiteTheme>) => void }) {
  const { media, reload } = useSquadTheme();
  const bgs = media.filter((m) => m.kind === "background");
  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold"><Icon name="image" className="text-accent-ink" /> Backgrounds</h2>
          <p className="text-sm text-muted">Pictures, GIFs or short looping videos. Tap one to use it.</p>
        </div>
        <Uploader kind="background" onDone={reload} label="Upload background" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
        <button
          onClick={() => setDraft({ background_id: null })}
          className={`grid aspect-video place-items-center rounded-2xl border-[1.5px] border-dashed bg-softer text-sm font-bold text-muted ring-[3px] transition ${draft.background_id === null ? "ring-accent" : "ring-transparent hover:border-accent"}`}
        >
          No background
        </button>
        {bgs.map((m) => (
          <div key={m.id} className={`group relative overflow-hidden rounded-2xl border-[1.5px] border-line ring-[3px] transition ${draft.background_id === m.id ? "ring-accent" : "ring-transparent"}`}>
            <button onClick={() => setDraft({ background_id: m.id })} className="relative block aspect-video w-full" aria-label={`Use ${m.title || "this background"}`}>
              {isVideo(m) ? (
                <video src={fileUrl(m.path)} muted loop playsInline autoPlay preload="metadata" className="absolute inset-0 size-full object-cover" />
              ) : (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={fileUrl(m.path)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover" />
              )}
              {draft.background_id === m.id && (
                <span className="absolute left-2 top-2 grid size-6 place-items-center rounded-full bg-accent text-on-accent"><Icon name="check" size={14} /></span>
              )}
            </button>
            <div className="flex items-center justify-between gap-1 bg-surface px-2.5 py-1.5">
              <span className="truncate text-xs font-semibold text-muted">{m.mime === "image/gif" ? "GIF" : isVideo(m) ? "Video" : "Picture"} · {mb(m.bytes)}</span>
              <ConfirmDelete label="Delete background" onDelete={async () => { await removeMedia(m); if (draft.background_id === m.id) setDraft({ background_id: null }); await reload(); }} />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}

function Look({ draft, setDraft }: { draft: SiteTheme; setDraft: (p: Partial<SiteTheme>) => void }) {
  return (
    <section className="card space-y-5 p-6">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold"><Icon name="palette" className="text-accent-ink" /> How it looks</h2>
      <div>
        <p className="text-xs font-bold tracking-widest text-muted">WHERE TO SHOW THE BACKGROUND</p>
        <div className="mt-2 grid gap-2 sm:grid-cols-2">
          {([
            { v: "home", label: "Home only", text: "Behind the daily quote at the top of Home." },
            { v: "everywhere", label: "Everywhere", text: "Also faded behind every page." },
          ] as const).map((o) => (
            <button key={o.v} onClick={() => setDraft({ scope: o.v })} className={`rounded-2xl border-[1.5px] p-3 text-left transition ${draft.scope === o.v ? "border-accent bg-soft" : "border-line hover:border-accent"}`}>
              <p className="font-bold">{o.label}</p>
              <p className="text-xs text-muted">{o.text}</p>
            </button>
          ))}
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between">
          <label htmlFor="dim" className="text-xs font-bold tracking-widest text-muted">DARKEN THE BACKGROUND</label>
          <span className="text-sm font-bold text-accent-ink">{Math.round(draft.dim * 100)}%</span>
        </div>
        <input id="dim" type="range" min={0} max={0.85} step={0.05} value={draft.dim} onChange={(e) => setDraft({ dim: Number(e.target.value) })} className="mt-2 w-full accent-[var(--accent)]" />
        <p className="text-xs text-muted">Turn it up if the quote is hard to read on a bright picture.</p>
      </div>
      <Toggle checked={draft.show_quote} onChange={(v) => setDraft({ show_quote: v })} label="Show a daily quote" hint="A new one from your list every day at midnight." />
    </section>
  );
}

function Music() {
  const { media, reload } = useSquadTheme();
  const songs = media.filter((m) => m.kind === "music");
  const [state, setState] = useState(musicState());
  useEffect(() => onMusicChange(() => setState(musicState())), []);

  async function rename(m: Media, patch: Partial<Pick<Media, "title" | "artist" | "credit">>) {
    await supabase.from("theme_media").update(patch).eq("id", m.id);
    reload();
  }

  return (
    <section className="card p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 font-display text-xl font-bold"><Icon name="music" className="text-accent-ink" /> Music</h2>
          <p className="text-sm text-muted">MP3s for the squad playlist. Friends press play themselves; it never starts on its own.</p>
        </div>
        <Uploader kind="music" onDone={reload} label="Upload MP3" />
      </div>
      {songs.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-softer p-4 text-sm text-muted">No songs yet. Use music you&apos;re allowed to share, like royalty-free lo-fi, and add the artist&apos;s credit if the license asks for it.</p>
      ) : (
        <ul className="mt-4 space-y-2">
          {songs.map((m) => {
            const idx = TRACKS.findIndex((t) => t.id === m.id);
            const playing = idx >= 0 && state.index === idx && state.playing;
            return (
              <li key={m.id} className="flex flex-wrap items-center gap-3 rounded-2xl border-[1.5px] border-line p-3">
                <button
                  onClick={() => (idx >= 0 && state.index === idx ? toggleMusic(loadPrefs().musicVol) : idx >= 0 && playTrack(idx, loadPrefs().musicVol))}
                  disabled={idx < 0}
                  className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-40"
                  aria-label={playing ? "Pause" : "Play"}
                  title={idx < 0 ? "Squad music is off on this device" : undefined}
                >
                  <Icon name={playing ? "pause" : "play"} size={16} />
                </button>
                <div className="grid min-w-0 flex-1 gap-1.5 sm:grid-cols-3">
                  <input defaultValue={m.title} onBlur={(e) => e.target.value.trim() !== m.title && rename(m, { title: e.target.value.trim().slice(0, 80) })} placeholder="Song title" aria-label="Song title" className="input py-1.5 text-sm font-bold" />
                  <input defaultValue={m.artist} onBlur={(e) => e.target.value.trim() !== m.artist && rename(m, { artist: e.target.value.trim().slice(0, 80) })} placeholder="Artist" aria-label="Artist" className="input py-1.5 text-sm" />
                  <input defaultValue={m.credit} onBlur={(e) => e.target.value.trim() !== m.credit && rename(m, { credit: e.target.value.trim().slice(0, 200) })} placeholder="Credit (optional)" aria-label="Credit" className="input py-1.5 text-sm" />
                </div>
                <span className="text-xs font-semibold text-muted">{mb(m.bytes)}</span>
                <ConfirmDelete label="Delete song" onDelete={async () => { await removeMedia(m); await reload(); }} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function Quotes({ admin }: { admin: boolean }) {
  const { quotes, reload, roomId } = useSquadTheme();
  const { session } = useMe();
  const members = useMembers();
  const me = session.user.id;
  const [body, setBody] = useState("");
  const [author, setAuthor] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const today = todaysQuote(quotes);

  async function add(rows: { body: string; author: string }[]) {
    setBusy(true);
    setError("");
    const { error } = await supabase.from("daily_quotes").insert(rows.map((q) => ({ ...q, room_id: roomId })));
    setBusy(false);
    if (error) return setError(error.message);
    setBody("");
    setAuthor("");
    reload();
  }

  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 font-display text-xl font-bold"><Icon name="quote" className="text-accent-ink" /> Daily quotes</h2>
      <p className="text-sm text-muted">Everyone in the room can add quotes. The whole room sees the same one all day, and the list goes round in order, one per day. You can delete your own{admin ? ", and as an admin anyone's" : ""}.</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim()) add([{ body: body.trim().slice(0, 280), author: author.trim().slice(0, 80) }]);
        }}
        className="mt-4 grid gap-2 sm:grid-cols-[1fr_12rem_auto]"
      >
        <input value={body} onChange={(e) => setBody(e.target.value)} maxLength={280} placeholder="Type a quote" aria-label="Quote" className="input py-2.5" />
        <input value={author} onChange={(e) => setAuthor(e.target.value)} maxLength={80} placeholder="Who said it (optional)" aria-label="Who said it" className="input py-2.5" />
        <button disabled={busy || !body.trim()} className="btn btn-primary py-2.5 disabled:opacity-50"><Icon name="plus" size={17} /> Add</button>
      </form>
      {error && <p className="mt-2 text-sm font-semibold text-red-500">{error}</p>}
      {quotes.length === 0 ? (
        <div className="mt-4 rounded-2xl bg-softer p-4 text-sm">
          <p className="text-muted">Until you add some, Mochi shows {STARTER_QUOTES.length} built-in study quotes.</p>
          {admin && <button onClick={() => add(STARTER_QUOTES)} disabled={busy} className="mt-2 font-bold text-accent-ink underline underline-offset-2">Copy Mochi&apos;s quotes into the list so you can edit them</button>}
        </div>
      ) : (
        <ul className="mt-4 divide-y-[1.5px] divide-line">
          {quotes.map((q) => (
            <li key={q.id} className="flex items-start gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">&ldquo;{q.body}&rdquo;</p>
                <p className="text-xs text-muted">
                  {q.author || "No name"}
                  {q.created_by && <> · added by {q.created_by === me ? "you" : members.get(q.created_by)?.display_name || "a friend"}</>}
                  {today.body === q.body && today.author === q.author && <span className="ml-2 rounded-full bg-soft px-2 py-0.5 font-bold text-accent-ink">Today</span>}
                </p>
              </div>
              {(admin || q.created_by === me) && <ConfirmDelete label="Delete quote" onDelete={async () => { await supabase.from("daily_quotes").delete().eq("id", q.id); await reload(); }} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function SquadThemePanel() {
  const { isRoomAdmin, room } = useRooms();
  const squad = useSquadTheme();
  const [draft, setDraftState] = useState<Partial<SiteTheme>>({});
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const [error, setError] = useState("");
  const current = { ...squad.savedSite, ...draft };
  const used = squad.media.reduce((a, m) => a + m.bytes, 0);
  const dirty = (Object.keys(draft) as (keyof SiteTheme)[]).some((k) => draft[k] !== squad.savedSite[k]);

  // preview everywhere while editing (the faded background behind pages follows too); drop it on leave
  const { preview } = squad;
  useEffect(() => () => preview(null), [preview]);
  const setDraft = (p: Partial<SiteTheme>) => {
    const next = { ...draft, ...p };
    setDraftState(next);
    preview(next);
  };

  async function save() {
    setStatus("saving");
    const { error } = await supabase.from("site_theme").update({ ...current, updated_at: new Date().toISOString() }).eq("room_id", squad.roomId);
    if (error) {
      setError(error.message);
      setStatus("error");
      return;
    }
    await squad.reload();
    setDraftState({});
    preview(null);
    setStatus("saved");
    setTimeout(() => setStatus(""), 2000);
  }

  if (!isRoomAdmin)
    return (
      <div className="mx-auto max-w-3xl space-y-6">
        <PageHeader title="Room quotes" subtitle={`Add quotes for everyone in ${room?.name ?? "the room"}. The owner and admins pick the background and music.`} />
        <QuoteBanner site={squad.site} background={squad.background} quote={squad.quote} />
        <Quotes admin={false} />
        <DeviceThemePrefs />
      </div>
    );

  const bgBg = current.background_id ? squad.media.find((m) => m.id === current.background_id) ?? null : null;
  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-24">
      <PageHeader title="Room theme" subtitle={`Everyone in ${room?.name ?? "the room"} sees this. Only the owner and admins can change the look; anyone can add quotes.`} />

      <div className="z-20 space-y-3 sm:sticky sm:top-2">
        <QuoteBanner site={current} background={bgBg} quote={squad.quote} className="shadow-lg" />
        {dirty && (
          <div className="card flex flex-wrap items-center justify-between gap-3 px-4 py-3 shadow-lg">
            <p className="text-sm font-semibold">Preview only. Save to show it to the room.</p>
            <div className="flex gap-2">
              <button onClick={() => { setDraftState({}); preview(null); }} className="btn btn-ghost py-2">Undo</button>
              <button onClick={save} disabled={status === "saving"} className="btn btn-primary py-2 disabled:opacity-60">{status === "saving" ? "Saving..." : "Save for everyone"}</button>
            </div>
          </div>
        )}
        {status === "saved" && <p className="card px-4 py-3 text-sm font-bold text-accent-ink">Saved! Your friends see it now.</p>}
        {status === "error" && <p className="card px-4 py-3 text-sm font-semibold text-red-500">{error}</p>}
      </div>

      <Backgrounds draft={current} setDraft={setDraft} />
      <Look draft={current} setDraft={setDraft} />
      <Music />
      <Quotes admin />

      <section className="card p-6">
        <div className="flex items-baseline justify-between text-sm font-bold">
          <span>Theme storage</span>
          <span className="text-accent-ink">{mb(used)} of {mb(LIMITS.total)}</span>
        </div>
        <div className="mt-2 h-3 overflow-hidden rounded-full bg-softer">
          <div className="h-full rounded-full bg-accent" style={{ width: `${Math.min(100, (used / LIMITS.total) * 100)}%` }} />
        </div>
        <p className="mt-2 text-xs text-muted">Each room gets {mb(LIMITS.total)} for its theme, because every room on the site shares one free plan: 1 GB for everything and about 5 GB of downloads a month. Every friend downloads the background once, then their browser keeps it. Pictures are shrunk for you; for moving backgrounds, a short MP4 is much lighter than a GIF.</p>
      </section>

      <DeviceThemePrefs />
    </div>
  );
}
