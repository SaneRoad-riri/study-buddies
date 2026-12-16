"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Icon, type IconName, isIconName } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { Field, Modal, SearchBox } from "@/components/ui";
import {
  type FoundRoom,
  JOIN_MODES,
  type JoinMode,
  type RoomLook,
  MAX_MEMBERS,
  MAX_OWNED,
  createRoom,
  findRooms,
  joinRoom,
  switchRoom,
  useRooms,
} from "@/lib/room";
import { supabase } from "@/lib/supabase";

// ---------------------------------------------------------------- private or shared
/** The `.or()` filter for lists: things shared with this room, plus your own private ones. */
export const roomScope = (roomId: string, ownerCol: string, me: string) => `room_id.eq.${roomId},and(room_id.is.null,${ownerCol}.eq.${me})`;

/** "Who can see this" for notes, decks and quizzes. */
export function Visibility({ isPrivate, onChange }: { isPrivate: boolean; onChange: (p: boolean) => void }) {
  const { room } = useRooms();
  const opt = (priv: boolean, icon: "room" | "eye", title: string, sub: string) => (
    <button
      type="button"
      onClick={() => onChange(priv)}
      aria-pressed={isPrivate === priv}
      className={`flex flex-1 items-center gap-2.5 rounded-2xl border-[1.5px] px-3 py-2.5 text-left transition ${isPrivate === priv ? "border-accent bg-soft" : "border-line hover:bg-softer"}`}
    >
      <span className={`grid size-8 shrink-0 place-items-center rounded-xl ${isPrivate === priv ? "bg-accent text-on-accent" : "bg-softer text-muted"}`}><Icon name={icon} size={17} /></span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-bold">{title}</span>
        <span className="block truncate text-xs text-muted">{sub}</span>
      </span>
    </button>
  );
  return (
    <Field label="Who can see this">
      <div className="flex flex-col gap-2 sm:flex-row">
        {opt(false, "room", `Everyone in ${room?.name ?? "this room"}`, "They can read and study it")}
        {opt(true, "eye", "Only me", "Private, nobody else sees it")}
      </div>
    </Field>
  );
}

export function PrivateTag({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 rounded-full bg-softer px-2 py-0.5 text-xs font-bold text-muted ${className}`} title="Only you can see this">
      <Icon name="eye" size={13} /> Only me
    </span>
  );
}

/** For a private item: one tap shares it with the current room (needed before it can go in the chat). */
export function ShareWithRoom({ table, id, onDone, className = "" }: { table: "notes" | "decks" | "quizzes"; id: number; onDone: () => void; className?: string }) {
  const { room } = useRooms();
  const [busy, setBusy] = useState(false);
  if (!room) return null;
  return (
    <button
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabase.from(table).update({ room_id: room.id }).eq("id", id);
        setBusy(false);
        onDone();
      }}
      className={`btn btn-ghost py-2 text-sm disabled:opacity-60 ${className}`}
      title={`Let everyone in ${room.name} see it`}
    >
      <Icon name="room" size={16} /> {busy ? "Sharing..." : `Share with ${room.name}`}
    </button>
  );
}

// ---------------------------------------------------------------- the room picker
export function RoomPicker({ mini = false, onNavigate }: { mini?: boolean; onNavigate?: () => void }) {
  const { rooms, room } = useRooms();
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const ref = useRef<HTMLDivElement>(null);
  const router = useRouter();

  useEffect(() => {
    if (!open) return;
    const close = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", esc);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", esc);
    };
  }, [open]);

  if (!room) return null;
  const go = (href: string) => {
    setOpen(false);
    onNavigate?.();
    router.push(href);
  };

  return (
    <div ref={ref} className="relative">
      <button
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          setPos({ left: r.right + 8, top: r.top });
          setOpen((o) => !o);
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        title={mini ? room.name : undefined}
        aria-label={mini ? `Room: ${room.name}. Switch rooms` : undefined}
        className={`flex w-full items-center gap-2.5 rounded-2xl border-[1.5px] border-line bg-surface text-left transition hover:border-accent ${mini ? "justify-center p-1.5" : "px-2.5 py-2"}`}
      >
        <RoomBadge room={room} />
        {!mini && (
          <>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold">{room.name}</span>
              <span className="block text-[11px] font-semibold text-muted">{rooms.length > 1 ? `${rooms.length} rooms · switch` : "Your room"}</span>
            </span>
            <Icon name="chevRight" size={16} className={`shrink-0 text-muted transition ${open ? "rotate-90" : ""}`} />
          </>
        )}
      </button>
      {open && (
        <div role="menu" style={mini ? { left: pos.left, top: pos.top } : undefined} className={`card z-50 p-2 shadow-xl ${mini ? "fixed w-64" : "absolute left-0 right-0 top-full mt-2"}`}>
          <p className="px-2 pb-1 pt-1 text-[11px] font-bold tracking-widest text-muted">YOUR ROOMS</p>
          <div className="max-h-64 overflow-y-auto">
            {rooms.map((r) => (
              <button
                key={r.id}
                role="menuitemradio"
                aria-checked={r.id === room.id}
                onClick={() => {
                  setOpen(false);
                  if (r.id !== room.id) switchRoom(r.id);
                }}
                className={`flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm font-semibold ${r.id === room.id ? "bg-soft text-accent-ink" : "hover:bg-softer"}`}
              >
                <RoomBadge room={r} size={28} />
                <span className="min-w-0 flex-1 truncate">{r.name}</span>
                {r.role !== "member" && <span className="text-[11px] font-bold text-muted">{r.role === "owner" ? "Owner" : "Admin"}</span>}
                {r.id === room.id && <Icon name="check" size={16} />}
              </button>
            ))}
          </div>
          <div className="mt-1 border-t-[1.5px] border-line pt-1">
            <button role="menuitem" onClick={() => go("/rooms/settings")} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm font-semibold hover:bg-softer">
              <Icon name="user" size={18} className="text-muted" /> {room.role === "member" ? "Room info and people" : "Room settings and invites"}
            </button>
            <button role="menuitem" onClick={() => go("/rooms")} className="flex w-full items-center gap-2.5 rounded-xl px-2 py-2 text-left text-sm font-semibold hover:bg-softer">
              <Icon name="plus" size={18} className="text-muted" /> Create or join a room
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Colors a room can have. The first ones match the app's pastel accents. */
export const ROOM_COLORS = ["#7c6bd6", "#a78bfa", "#e8608a", "#f472b6", "#f08a5d", "#e0a420", "#3fb68b", "#14b8a6", "#4a9be8", "#64748b"];
/** Logos to pick from (names in the Icon set). */
export const ROOM_ICONS: IconName[] = ["books", "book", "notes", "cards", "quiz", "star", "sparkle", "flame", "trophy", "crown", "target", "coffee", "music", "headphones", "timer", "palette", "room", "chat", "rain", "pin"];

const roomPhotoUrl = (path: string) => supabase.storage.from("theme").getPublicUrl(path).data.publicUrl;
const defaultColor = (name: string) => ROOM_COLORS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % 7];
export const roomInitials = (name: string) =>
  name.replace(/[^\p{L}\p{N}\s]/gu, "").split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join("") || "R";

/** The room's photo, or its logo or initials on its color. `photoUrl` overrides the saved photo (for previews). */
export function RoomBadge({ room, size = 34, photoUrl }: { room: RoomLook; size?: number; photoUrl?: string | null }) {
  const color = room.color || defaultColor(room.name);
  const photo = photoUrl !== undefined ? photoUrl : room.photo_path ? roomPhotoUrl(room.photo_path) : null;
  const radius = Math.max(8, Math.round(size * 0.3));
  if (photo)
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photo} alt="" aria-hidden width={size} height={size} className="shrink-0 object-cover" style={{ width: size, height: size, borderRadius: radius, background: color }} />
    );
  return (
    <span
      className="grid shrink-0 place-items-center font-display font-bold text-white"
      style={{ width: size, height: size, borderRadius: radius, fontSize: size * 0.38, background: color, ["--soft" as string]: "rgba(255,255,255,0.28)" }}
      aria-hidden
    >
      {room.icon && isIconName(room.icon) ? <Icon name={room.icon} size={Math.round(size * 0.58)} /> : roomInitials(room.name)}
    </span>
  );
}

// ---------------------------------------------------------------- create, join, find
function ModePicker({ mode, setMode, password, setPassword, passwordHint }: { mode: JoinMode; setMode: (m: JoinMode) => void; password: string; setPassword: (p: string) => void; passwordHint?: string }) {
  return (
    <>
      <Field label="How people get in">
        <div className="grid gap-2">
          {(Object.keys(JOIN_MODES) as JoinMode[]).map((m) => (
            <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] p-3 transition ${mode === m ? "border-accent bg-soft" : "border-line hover:bg-softer"}`}>
              <input type="radio" name="join-mode" checked={mode === m} onChange={() => setMode(m)} className="mt-1 accent-[var(--accent)]" />
              <span>
                <span className="block text-sm font-bold">{JOIN_MODES[m].label}</span>
                <span className="block text-xs text-muted">{JOIN_MODES[m].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </Field>
      {mode === "password" && (
        <Field label="Room password" hint={passwordHint ?? "At least 4 characters. Share it only with people you want in."}>
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="text" autoComplete="off" minLength={4} maxLength={60} className="input" placeholder="Something your friends will remember" />
        </Field>
      )}
    </>
  );
}

function CreateRoom({ onDone }: { onDone: () => void }) {
  const { rooms } = useRooms();
  const owned = rooms.filter((r) => r.role === "owner").length;
  const [name, setName] = useState("");
  const [mode, setMode] = useState<JoinMode>("invite");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await createRoom(name, mode, password);
    setBusy(false);
    if (r.error) return setError(r.error);
    onDone();
  }
  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Room name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className="input" placeholder="Nursing Batch 2027" autoFocus />
      </Field>
      <ModePicker mode={mode} setMode={setMode} password={password} setPassword={setPassword} />
      <p className="text-xs text-muted">
        The room gets its own group chat, study call, leaderboard, schedule and quotes. Up to {MAX_MEMBERS} people. You own {owned} of {MAX_OWNED} rooms you can make.
      </p>
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <button disabled={busy || !name.trim() || (mode === "password" && password.length < 4)} className="btn btn-primary w-full disabled:opacity-50">
        {busy ? "Making your room..." : "Create room"}
      </button>
    </form>
  );
}

/** Pulls the code out of a pasted invite link, or takes the code as typed. */
export function codeFrom(text: string) {
  const t = text.trim();
  const m = t.match(/[?&]invite=([A-Za-z0-9]+)/);
  return (m ? m[1] : t).replace(/[^A-Za-z0-9]/g, "").toUpperCase().slice(0, 12);
}

function JoinByCode({ onDone }: { onDone: () => void }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        const r = await joinRoom({ code: codeFrom(code) });
        setBusy(false);
        if (r.error) return setError(r.error);
        onDone();
      }}
      className="space-y-3"
    >
      <input value={code} onChange={(e) => setCode(e.target.value)} placeholder="Paste the invite link or code" className="input" aria-label="Invite link or code" />
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <button disabled={busy || !codeFrom(code)} className="btn btn-primary w-full disabled:opacity-50">{busy ? "Joining..." : "Join room"}</button>
    </form>
  );
}

function FindRooms({ onDone }: { onDone: () => void }) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<FoundRoom[] | null>(null);
  const [pw, setPw] = useState<FoundRoom | null>(null);
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");

  const search = useCallback(async (text: string) => setList(await findRooms(text)), []);
  useEffect(() => {
    const t = setTimeout(() => search(q), 250);
    return () => clearTimeout(t);
  }, [q, search]);

  async function join(r: FoundRoom, pass?: string) {
    setBusy(r.id);
    setError("");
    const res = await joinRoom({ room: r.id, password: pass });
    setBusy(null);
    if (res.error) return setError(res.error);
    setPw(null);
    setPassword("");
    onDone();
  }

  return (
    <div>
<SearchBox value={q} onChange={setQ} placeholder="Search open and password rooms" />
      {error && !pw && <p className="mt-3 rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="mt-3 space-y-2">
        {list === null ? (
          <p className="text-sm text-muted">Looking...</p>
        ) : list.length === 0 ? (
          <p className="rounded-2xl bg-softer p-4 text-sm text-muted">{q.trim() ? "No rooms with that name." : "No open rooms yet. Make one, or ask a friend for their invite link."}</p>
        ) : (
          list.map((r) => (
            <div key={r.id} className="flex items-center gap-3 rounded-2xl border-[1.5px] border-line p-3">
              <RoomBadge room={r} />
              <div className="min-w-0 flex-1">
                <p className="truncate font-bold">{r.name}</p>
                <p className="truncate text-xs text-muted">
                  {r.members} {r.members === 1 ? "person" : "people"}{r.owner_name ? ` · by ${r.owner_name}` : ""}{r.description ? ` · ${r.description}` : ""}
                </p>
              </div>
              {r.joined ? (
                <button onClick={() => switchRoom(r.id).then(onDone)} className="btn btn-ghost py-2 text-sm">Open</button>
              ) : r.members >= MAX_MEMBERS ? (
                <span className="text-xs font-bold text-muted">Full</span>
              ) : r.join_mode === "password" ? (
                <button onClick={() => { setPw(r); setError(""); }} className="btn btn-ghost py-2 text-sm"><Icon name="eye" size={15} /> Password</button>
              ) : (
                <button disabled={busy === r.id} onClick={() => join(r)} className="btn btn-primary py-2 text-sm disabled:opacity-60">{busy === r.id ? "Joining..." : "Join"}</button>
              )}
            </div>
          ))
        )}
      </div>
      <Modal open={!!pw} onClose={() => setPw(null)} title={pw ? `Join ${pw.name}` : ""}>
        <form onSubmit={(e) => { e.preventDefault(); if (pw) join(pw, password); }} className="space-y-3">
          <Field label="Room password">
            <input value={password} onChange={(e) => setPassword(e.target.value)} className="input" autoFocus autoComplete="off" />
          </Field>
          {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
          <button disabled={!password || busy === pw?.id} className="btn btn-primary w-full disabled:opacity-50">{busy === pw?.id ? "Checking..." : "Join room"}</button>
        </form>
      </Modal>
    </div>
  );
}

/** Your rooms, plus create, join with a link and find. Used by /rooms and by the first screen when you're in none. */
export function RoomsHub({ first = false, onDone }: { first?: boolean; onDone?: () => void }) {
  const { rooms, room } = useRooms();
  const router = useRouter();
  const [tab, setTab] = useState<"join" | "create" | "find">("join");
  const done = () => (onDone ? onDone() : router.push("/home"));
  const tabs: { id: typeof tab; label: string }[] = [
    { id: "join", label: "Have a link" },
    { id: "find", label: "Find a room" },
    { id: "create", label: "Make my own" },
  ];
  return (
    <div className="space-y-6">
      {!first && rooms.length > 0 && (
        <section className="card p-6">
          <h2 className="font-display text-xl font-bold">Your rooms</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {rooms.map((r) => (
              <button
                key={r.id}
                onClick={() => switchRoom(r.id).then(() => router.push("/home"))}
                className={`flex items-center gap-3 rounded-2xl border-[1.5px] p-3 text-left transition hover:border-accent ${r.id === room?.id ? "border-accent bg-soft" : "border-line"}`}
              >
                <RoomBadge room={r} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-bold">{r.name}</span>
                  <span className="block text-xs text-muted">{r.role === "owner" ? "You own it" : r.role === "admin" ? "You're an admin" : "Member"} · {JOIN_MODES[r.join_mode].label}</span>
                </span>
                {r.id === room?.id && <span className="text-xs font-bold text-accent-ink">Open now</span>}
              </button>
            ))}
          </div>
        </section>
      )}
      <section className="card p-6">
        <div className="flex flex-wrap gap-1.5" role="tablist">
          {tabs.map((t) => (
            <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${tab === t.id ? "bg-accent text-on-accent" : "bg-softer text-accent-ink"}`}>
              {t.label}
            </button>
          ))}
        </div>
        <div className="mt-5">
          {tab === "join" && (
            <>
              <p className="mb-3 text-sm text-muted">Got an invite link or code from a friend? Paste it here.</p>
              <JoinByCode onDone={done} />
            </>
          )}
          {tab === "find" && <FindRooms onDone={done} />}
          {tab === "create" && <CreateRoom onDone={done} />}
        </div>
      </section>
    </div>
  );
}

/** First screen for someone who isn't in any room yet. */
export function RoomsGate({ notice }: { notice?: string }) {
  return (
    <div className="min-h-screen px-5 py-10">
      <div className="mx-auto max-w-xl">
        <div className="text-center">
          <div className="floaty mx-auto w-fit"><Mascot size={80} mood="wow" /></div>
          <h1 className="mt-4 font-display text-3xl font-bold">Pick a study room</h1>
          <p className="mt-2 text-muted">Rooms are small groups with their own chat, study call and leaderboard. Join your friends with their link, find an open room, or make your own.</p>
        </div>
        {notice && <p className="mt-5 rounded-2xl bg-peach p-3 text-center text-sm font-semibold">{notice}</p>}
        <div className="mt-6">
          <RoomsHub first onDone={() => {}} />
        </div>
        <p className="mt-6 text-center">
          <button onClick={() => supabase.auth.signOut()} className="text-sm font-semibold text-muted underline">Use a different Google account</button>
        </p>
      </div>
    </div>
  );
}
