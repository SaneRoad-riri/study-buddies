"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon } from "@/components/Icon";
import { ROOM_COLORS, ROOM_ICONS, RoomBadge, roomInitials } from "@/components/Rooms";
import { Field, Modal, PageHeader } from "@/components/ui";
import { type Member, useMembers } from "@/lib/data";
import { JOIN_MODES, type JoinMode, MAX_MEMBERS, deleteRoom, inviteLink, leaveRoom, roomCall, saveRoomLook, useRooms } from "@/lib/room";
import { supabase } from "@/lib/supabase";

function InviteBox({ roomId, roomName }: { roomId: string; roomName: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => {
    supabase.rpc("room_invite_code", { room: roomId }).then(({ data }) => setCode((data as string) ?? null));
  }, [roomId]);

  const link = code ? inviteLink(code) : "";
  const message = code
    ? `Come study with me in "${roomName}" on Study Buddies! We keep each other on track, log our hours, and see who studies the most each week.\n\nJoin here: ${link}\nInvite code: ${code}`
    : "";

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {}
  }

  async function regenerate() {
    const r = await roomCall("new_room_code", { room: roomId });
    if (r.data) setCode(r.data as string);
    setConfirmNew(false);
  }

  return (
    <section className="card bg-soft p-6">
      <h2 className="font-display text-xl font-bold">Invite friends</h2>
      <p className="mt-1 text-sm text-ink/75">Anyone with this link or code can join, whatever the room&apos;s setting. Send the link, or tell them the code after they sign in.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="rounded-2xl bg-surface px-5 py-2.5 font-display text-2xl font-bold tracking-[0.25em]">{code ?? "······"}</span>
        <button onClick={() => code && copy(code, "code")} className="btn btn-ghost py-2.5"><Icon name={copied === "code" ? "check" : "copy"} size={17} /> {copied === "code" ? "Copied" : "Copy code"}</button>
        <button onClick={() => link && copy(link, "link")} className="btn btn-ghost py-2.5"><Icon name={copied === "link" ? "check" : "link"} size={17} /> {copied === "link" ? "Copied" : "Copy link"}</button>
      </div>
      {message && (
        <div className="mt-4 rounded-2xl bg-surface p-4">
          <p className="whitespace-pre-line text-sm">{message}</p>
          <button onClick={() => copy(message, "msg")} className="btn btn-primary mt-3 py-2.5">
            <Icon name={copied === "msg" ? "check" : "mail"} size={17} /> {copied === "msg" ? "Copied! Paste it in your group chat" : "Copy invite message"}
          </button>
        </div>
      )}
      <div className="mt-4 text-sm">
        {confirmNew ? (
          <span className="font-semibold">
            The old link and code will stop working (people already in stay in).{" "}
            <button onClick={regenerate} className="font-bold text-accent-ink underline">Make a new one</button>{" · "}
            <button onClick={() => setConfirmNew(false)} className="text-muted underline">Cancel</button>
          </span>
        ) : (
          <button onClick={() => setConfirmNew(true)} className="font-semibold text-muted underline">Link leaked? Make a new one</button>
        )}
      </div>
    </section>
  );
}

/** A square, 256px WebP of the middle of the picture (about 10-30 KB). */
async function squarePhoto(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Pick a picture (JPG, PNG, WebP or HEIC).");
  const bmp = await createImageBitmap(file).catch(() => {
    throw new Error("Couldn't open that picture. Try a JPG or PNG.");
  });
  const side = Math.min(bmp.width, bmp.height);
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  c.getContext("2d")!.drawImage(bmp, (bmp.width - side) / 2, (bmp.height - side) / 2, side, side, 0, 0, 256, 256);
  bmp.close();
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/webp", 0.85));
  if (!blob) throw new Error("Couldn't save that picture.");
  return blob;
}

function RoomLookEditor() {
  const { room } = useRooms();
  const r = room!;
  const input = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(r.name);
  const [color, setColor] = useState<string | null>(r.color);
  const [icon, setIcon] = useState<string | null>(r.icon);
  // photo: keep the saved one, remove it, or a new picture waiting to upload
  const [photo, setPhoto] = useState<{ kind: "saved" } | { kind: "none" } | { kind: "new"; blob: Blob; url: string }>(r.photo_path ? { kind: "saved" } : { kind: "none" });
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");

  useEffect(() => () => void (photo.kind === "new" && URL.revokeObjectURL(photo.url)), [photo]);

  const shown = color ?? (r.color || null);
  const preview = { name: name.trim() || r.name, color: shown, icon, photo_path: photo.kind === "saved" ? r.photo_path : null };
  const previewUrl = photo.kind === "new" ? photo.url : undefined;
  const dirty = name.trim() !== r.name || color !== r.color || icon !== r.icon || photo.kind === "new" || (photo.kind === "none" && !!r.photo_path);

  async function pick(files: FileList | null) {
    const f = files?.[0];
    if (input.current) input.current.value = "";
    if (!f) return;
    setError("");
    try {
      const blob = await squarePhoto(f);
      setPhoto({ kind: "new", blob, url: URL.createObjectURL(blob) });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't use that picture.");
    }
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setStatus("saving");
    setError("");
    let path = photo.kind === "saved" ? r.photo_path : null;
    if (photo.kind === "new") {
      path = `${r.id}/logo/${crypto.randomUUID()}.webp`;
      const up = await supabase.storage.from("theme").upload(path, photo.blob, { contentType: "image/webp", cacheControl: "31536000" });
      if (up.error) {
        setStatus("");
        return setError(`Couldn't upload the photo: ${up.error.message}`);
      }
    }
    const res = await saveRoomLook(r.id, { name, color, icon, photo_path: path });
    if (res.error) {
      if (photo.kind === "new" && path) await supabase.storage.from("theme").remove([path]);
      setStatus("");
      return setError(res.error);
    }
    // the old photo isn't used anymore
    if (r.photo_path && r.photo_path !== path) await supabase.storage.from("theme").remove([r.photo_path]);
    setPhoto(path ? { kind: "saved" } : { kind: "none" });
    setStatus("saved");
    setTimeout(() => setStatus(""), 2000);
  }

  const hasPhoto = photo.kind === "new" || (photo.kind === "saved" && !!r.photo_path);

  return (
    <form onSubmit={save} className="card space-y-5 p-6">
      <h2 className="font-display text-xl font-bold">Name, photo and color</h2>
      <div className="flex flex-wrap items-center gap-5 rounded-2xl bg-softer p-4">
        <RoomBadge room={preview} photoUrl={previewUrl} size={88} />
        <div className="min-w-40 flex-1 space-y-2">
          <p className="truncate font-display text-lg font-bold">{preview.name}</p>
          <div className="flex flex-wrap items-center gap-2">
            <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => pick(e.target.files)} />
            <button type="button" onClick={() => input.current?.click()} className="btn btn-ghost whitespace-nowrap py-2 text-sm">
              <Icon name="image" size={16} /> {hasPhoto ? "Change photo" : "Upload a photo"}
            </button>
            {hasPhoto && (
              <button type="button" onClick={() => setPhoto({ kind: "none" })} className="btn btn-ghost whitespace-nowrap py-2 text-sm text-red-500">
                <Icon name="trash" size={16} /> Remove
              </button>
            )}
          </div>
          <p className="text-xs text-muted">{hasPhoto ? "The photo shows instead of the logo. It's cropped to a square." : "No photo? Pick a logo and a color below."}</p>
        </div>
      </div>
      <Field label="Room name">
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className="input" />
      </Field>
      <Field label="Color">
        <div className="flex flex-wrap items-center gap-2">
          {ROOM_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setColor(c)}
              aria-label={`Color ${c}`}
              aria-pressed={shown === c}
              className={`grid size-9 place-items-center rounded-full text-white ring-offset-2 ring-offset-[var(--surface)] transition ${shown === c ? "ring-2 ring-ink" : "hover:scale-110"}`}
              style={{ background: c }}
            >
              {shown === c && <Icon name="check" size={16} />}
            </button>
          ))}
          <label className={`relative grid size-9 cursor-pointer place-items-center overflow-hidden rounded-full border-[1.5px] border-line ${shown && !ROOM_COLORS.includes(shown) ? "ring-2 ring-ink ring-offset-2" : ""}`} title="Any color">
            <span className="absolute inset-0" style={{ background: shown && !ROOM_COLORS.includes(shown) ? shown : "conic-gradient(#f87171,#facc15,#4ade80,#60a5fa,#c084fc,#f87171)" }} />
            <input type="color" value={shown ?? "#7c6bd6"} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" aria-label="Pick any color" />
          </label>
        </div>
      </Field>
      <Field label="Logo" hint={hasPhoto ? "Shows when there's no photo, and as the photo's background while it loads." : undefined}>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setIcon(null)}
            aria-pressed={!icon}
            className={`grid size-11 place-items-center rounded-xl border-[1.5px] font-display text-sm font-bold transition ${!icon ? "border-accent bg-soft text-accent-ink" : "border-line hover:bg-softer"}`}
            title="Initials"
          >
            {roomInitials(preview.name)}
          </button>
          {ROOM_ICONS.map((i) => (
            <button
              key={i}
              type="button"
              onClick={() => setIcon(i)}
              aria-pressed={icon === i}
              aria-label={`Logo: ${i}`}
              className={`grid size-11 place-items-center rounded-xl border-[1.5px] transition ${icon === i ? "border-accent bg-soft text-accent-ink" : "border-line hover:bg-softer"}`}
            >
              <Icon name={i} size={22} />
            </button>
          ))}
        </div>
      </Field>
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex items-center gap-3">
        <button disabled={!dirty || status === "saving" || !name.trim()} className="btn btn-primary disabled:opacity-50">{status === "saving" ? "Saving..." : "Save look"}</button>
        {status === "saved" && <span className="font-bold text-accent-ink">Saved! Everyone in the room sees it now.</span>}
      </div>
    </form>
  );
}

function Details() {
  const { room } = useRooms();
  const [description, setDescription] = useState(room!.description ?? "");
  const [mode, setMode] = useState<JoinMode>(room!.join_mode);
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState<"" | "saving" | "saved">("");
  const [error, setError] = useState("");
  const needsPassword = mode === "password" && room!.join_mode !== "password";
  const dirty = description.trim() !== (room!.description ?? "") || mode !== room!.join_mode || !!password;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setStatus("saving");
    setError("");
    const r = await roomCall("update_room", { room: room!.id, room_name: room!.name, room_description: description, mode, pass: mode === "password" && password ? password : null });
    if (r.error) {
      setStatus("");
      return setError(r.error);
    }
    setPassword("");
    setStatus("saved");
    setTimeout(() => setStatus(""), 2000);
  }

  return (
    <form onSubmit={save} className="card space-y-5 p-6">
      <h2 className="font-display text-xl font-bold">Description and joining</h2>
      <Field label="Short description" hint="Shows in Find rooms. Optional.">
        <input value={description} onChange={(e) => setDescription(e.target.value)} maxLength={160} className="input" placeholder="BSN 3rd year, med-surg and pharma" />
      </Field>
      <Field label="How people get in">
        <div className="grid gap-2">
          {(Object.keys(JOIN_MODES) as JoinMode[]).map((m) => (
            <label key={m} className={`flex cursor-pointer items-start gap-3 rounded-2xl border-[1.5px] p-3 transition ${mode === m ? "border-accent bg-soft" : "border-line hover:bg-softer"}`}>
              <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="mt-1 accent-[var(--accent)]" />
              <span>
                <span className="block text-sm font-bold">{JOIN_MODES[m].label}</span>
                <span className="block text-xs text-muted">{JOIN_MODES[m].hint}</span>
              </span>
            </label>
          ))}
        </div>
      </Field>
      {mode === "password" && (
        <Field label={needsPassword ? "Room password" : "New password"} hint={needsPassword ? "At least 4 characters." : "Leave empty to keep the current password."}>
          <input value={password} onChange={(e) => setPassword(e.target.value)} minLength={4} maxLength={60} autoComplete="off" className="input" required={needsPassword} />
        </Field>
      )}
      {error && <p className="rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="flex items-center gap-3">
        <button disabled={!dirty || status === "saving"} className="btn btn-primary disabled:opacity-50">{status === "saving" ? "Saving..." : "Save changes"}</button>
        {status === "saved" && <span className="font-bold text-accent-ink">Saved!</span>}
      </div>
    </form>
  );
}

function People() {
  const { session } = useMe();
  const { room } = useRooms();
  const members = useMembers();
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [confirm, setConfirm] = useState<{ kind: "remove" | "owner"; m: Member } | null>(null);
  const me = session.user.id;
  const myRole = room!.role;
  const order = { owner: 0, admin: 1, member: 2 } as const;
  const list = [...members.values()].sort((a, b) => order[a.role] - order[b.role] || (a.display_name ?? "").localeCompare(b.display_name ?? ""));

  async function act(fn: string, args: Record<string, unknown>, key: string) {
    setBusy(key);
    setError("");
    const r = await roomCall(fn, { room: room!.id, ...args });
    setBusy("");
    setConfirm(null);
    if (r.error) setError(r.error);
  }

  const canRemove = (m: Member) => m.id !== me && m.role !== "owner" && (myRole === "owner" || (myRole === "admin" && m.role === "member"));

  return (
    <section className="card p-6">
      <h2 className="font-display text-xl font-bold">People <span className="text-muted">({members.size}/{MAX_MEMBERS})</span></h2>
      {error && <p className="mt-3 rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <ul className="mt-3 divide-y-[1.5px] divide-line">
        {list.map((m) => (
          <li key={m.id} className="flex flex-wrap items-center gap-3 py-3">
            <Avatar name={m.display_name || "?"} url={m.avatar_url} emoji={m.avatar_emoji} accent={m.accent} size={36} />
            <span className="min-w-0 flex-1">
              <span className="block truncate font-bold">{m.display_name || "Friend"}{m.id === me ? " (you)" : ""}</span>
              <span className="text-xs font-semibold text-muted">{m.role === "owner" ? "Owner" : m.role === "admin" ? "Admin" : "Member"}</span>
            </span>
            {myRole === "owner" && m.id !== me && (
              <>
                <button disabled={!!busy} onClick={() => act("set_member_role", { member: m.id, new_role: m.role === "admin" ? "member" : "admin" }, m.id + "role")} className="btn btn-ghost py-1.5 text-xs disabled:opacity-50">
                  {m.role === "admin" ? "Remove admin" : "Make admin"}
                </button>
                <button disabled={!!busy} onClick={() => setConfirm({ kind: "owner", m })} className="btn btn-ghost py-1.5 text-xs disabled:opacity-50">Make owner</button>
              </>
            )}
            {canRemove(m) && (
              <button disabled={!!busy} onClick={() => setConfirm({ kind: "remove", m })} className="btn btn-ghost py-1.5 text-xs text-red-500 disabled:opacity-50">Remove</button>
            )}
          </li>
        ))}
      </ul>
      <Modal open={!!confirm} onClose={() => setConfirm(null)} title={confirm?.kind === "owner" ? "Hand over the room?" : "Remove from the room?"}>
        {confirm && (
          <div className="space-y-4">
            <p className="text-sm">
              {confirm.kind === "owner"
                ? `${confirm.m.display_name || "They"} will own ${room!.name} and can delete it. You'll stay in as an admin.`
                : `${confirm.m.display_name || "They"} will lose access to this room's chat, call and shared things. They can come back only if they join again.`}
            </p>
            <div className="flex gap-2">
              <button
                disabled={!!busy}
                onClick={() => (confirm.kind === "owner" ? act("transfer_room", { member: confirm.m.id }, "owner") : act("remove_member", { member: confirm.m.id }, "remove"))}
                className={`btn ${confirm.kind === "remove" ? "bg-[#d93a3a] text-white" : "btn-primary"} disabled:opacity-50`}
              >
                {confirm.kind === "owner" ? "Make owner" : "Remove"}
              </button>
              <button onClick={() => setConfirm(null)} className="btn btn-ghost">Cancel</button>
            </div>
          </div>
        )}
      </Modal>
    </section>
  );
}

function LeaveOrDelete() {
  const { room, rooms } = useRooms();
  const members = useMembers();
  const router = useRouter();
  const [ask, setAsk] = useState<"leave" | "delete" | null>(null);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState("");
  const owner = room!.role === "owner";
  const alone = members.size <= 1;

  async function go() {
    setError("");
    const r = ask === "delete" ? await deleteRoom(room!.id) : await leaveRoom(room!.id);
    if (r.error) return setError(r.error);
    setAsk(null);
    router.push(rooms.length > 1 ? "/home" : "/rooms");
  }

  return (
    <section className="card p-6">
      <h2 className="font-display text-xl font-bold">Leave room</h2>
      <p className="mt-1 text-sm text-muted">
        {owner && !alone ? "You own this room, so hand it to someone above before you leave. Or delete it for everyone." : "Your notes, decks and quizzes stay yours. Things you shared with this room stop showing here."}
      </p>
      {error && <p className="mt-3 rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
      <div className="mt-4 flex flex-wrap gap-2">
        {(!owner || alone) && <button onClick={() => setAsk("leave")} className="btn btn-ghost"><Icon name="logout" size={18} /> Leave {room!.name}</button>}
        {owner && <button onClick={() => setAsk("delete")} className="btn btn-ghost text-red-500"><Icon name="trash" size={18} /> Delete room</button>}
      </div>
      <Modal open={!!ask} onClose={() => { setAsk(null); setTyped(""); }} title={ask === "delete" ? "Delete this room?" : "Leave this room?"}>
        <div className="space-y-4">
          <p className="text-sm">
            {ask === "delete"
              ? `This deletes ${room!.name}'s chat, schedule, focus wall, subjects, quotes and theme for everyone. Notes, decks and quizzes shared here go back to being private to whoever made them. This can't be undone.`
              : owner
                ? `You're the only one here, so leaving deletes ${room!.name}.`
                : `You can come back later with an invite link${room!.join_mode !== "invite" ? " or from Find rooms" : ""}.`}
          </p>
          {ask === "delete" && (
            <Field label={`Type the room name to confirm`}>
              <input value={typed} onChange={(e) => setTyped(e.target.value)} className="input" placeholder={room!.name} />
            </Field>
          )}
          <div className="flex gap-2">
            <button disabled={ask === "delete" && typed.trim() !== room!.name} onClick={go} className="btn bg-[#d93a3a] text-white disabled:opacity-50">
              {ask === "delete" ? "Delete for everyone" : "Leave room"}
            </button>
            <button onClick={() => { setAsk(null); setTyped(""); }} className="btn btn-ghost">Cancel</button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

export default function RoomSettingsPage() {
  const { room, isRoomAdmin } = useRooms();
  if (!room) return null;
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex items-center gap-4">
        <RoomBadge room={room} size={56} />
        <PageHeader title={room.name} subtitle={room.description || (isRoomAdmin ? "Change the room, invite people and manage who's in." : "Who's in this room.")} />
      </div>
      {isRoomAdmin && <RoomLookEditor key={room.id} />}
      {isRoomAdmin && <InviteBox key={room.id} roomId={room.id} roomName={room.name} />}
      {isRoomAdmin && <Details key={room.id + room.name + room.join_mode} />}
      {!isRoomAdmin && (
        <section className="card p-6 text-sm text-muted">
          <p><span className="font-bold text-ink">{JOIN_MODES[room.join_mode].label}.</span> {JOIN_MODES[room.join_mode].hint} Ask the owner or an admin for the invite link.</p>
        </section>
      )}
      <People />
      <LeaveOrDelete />
    </div>
  );
}
