"use client";

import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase";

// Rooms: each has its own chat, call, leaderboard, schedule, focus wall, subjects, quotes and theme.
// You can be in several; the one you have open is "the current room". Notes, decks and quizzes are
// shared with one room, or private (room_id null).

export type JoinMode = "invite" | "password" | "open";
export type Role = "owner" | "admin" | "member";
export type Room = {
  id: string;
  name: string;
  description: string | null;
  owner_id: string;
  join_mode: JoinMode;
  created_at: string;
  role: Role;
  color: string | null;
  icon: string | null;
  photo_path: string | null;
};

/** What a room badge needs: the name, plus the color, logo and photo the admins picked. */
export type RoomLook = { name: string; color?: string | null; icon?: string | null; photo_path?: string | null };

export const JOIN_MODES: Record<JoinMode, { label: string; hint: string }> = {
  invite: { label: "Invite link only", hint: "Only people with the link can join." },
  password: { label: "Password", hint: "Shows up in Find rooms. People type the password to join. The link works too." },
  open: { label: "Open to all", hint: "Shows up in Find rooms. Anyone can join in one tap." },
};

export const MAX_MEMBERS = 30;
export const MAX_OWNED = 5;
const ROOM_KEY = "sb-room";
const LOOK_CHANNEL = "room-look";

type State = { rooms: Room[]; currentId: string | null; ready: boolean };
let state: State = { rooms: [], currentId: null, ready: false };
const subs = new Set<() => void>();
const emit = (s: Partial<State>) => {
  state = { ...state, ...s };
  subs.forEach((f) => f());
};
const subscribe = (f: () => void) => (subs.add(f), () => subs.delete(f));

/** The room you have open right now (null before rooms load, or when you're in none). */
export const getRoomId = () => state.currentId;

/** Run `f` whenever the current room changes. */
export function onRoomChange(f: (id: string | null) => void) {
  let last = state.currentId;
  return subscribe(() => {
    if (state.currentId === last) return;
    last = state.currentId;
    f(last);
  });
}

let loadedFor: string | null = null;
let loading: Promise<void> | null = null;

/** Load your rooms. `preferred` is the room saved on your profile. */
export function loadRooms(userId: string, preferred?: string | null) {
  loadedFor = userId;
  loading = Promise.resolve(
    supabase.from("room_members").select("role, rooms(id, name, description, owner_id, join_mode, created_at, color, icon, photo_path)").eq("user_id", userId),
  ).then(({ data, error }) => {
    if (error) {
      emit({ ready: true });
      return;
    }
    type Row = { role: Role; rooms: Omit<Room, "role"> | null };
    const rooms = ((data ?? []) as unknown as Row[])
      .filter((r) => r.rooms)
      .map((r) => ({ ...(r.rooms as Omit<Room, "role">), role: r.role }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const saved = typeof window !== "undefined" ? localStorage.getItem(ROOM_KEY) : null;
    // a chat notification opens /chat?room=ID: jump to that room
    const fromUrl = typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("room") : null;
    const pick = [state.currentId, fromUrl, preferred, saved].find((id) => id && rooms.some((r) => r.id === id)) ?? rooms[0]?.id ?? null;
    emit({ rooms, currentId: pick, ready: true });
    if (pick) localStorage.setItem(ROOM_KEY, pick);
  });
  return loading;
}

export function reloadRooms() {
  return loadedFor ? loadRooms(loadedFor) : Promise.resolve();
}

/** Open another of your rooms. Saved on this device and on your profile (new things you add go there). */
export async function switchRoom(id: string) {
  if (!state.rooms.some((r) => r.id === id)) await reloadRooms();
  if (!state.rooms.some((r) => r.id === id)) return;
  localStorage.setItem(ROOM_KEY, id);
  emit({ currentId: id });
  if (loadedFor) await supabase.from("profiles").update({ current_room: id }).eq("id", loadedFor);
}

export function useRooms() {
  const s = useSyncExternalStore(subscribe, () => state, () => state);
  const room = s.rooms.find((r) => r.id === s.currentId) ?? null;
  return { ...s, room, roomId: room?.id ?? null, isRoomAdmin: room?.role === "owner" || room?.role === "admin" };
}

/** Keeps your room list fresh: joined, removed, made admin, room renamed. */
export function useRoomsLive(userId: string | undefined) {
  useEffect(() => {
    if (!userId) return;
    const ch = supabase
      .channel(`my-rooms-${userId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "room_members", filter: `user_id=eq.${userId}` }, () => reloadRooms())
      .subscribe();
    // an admin renamed a room or changed its photo or color: reload if it's one of ours
    const look = supabase
      .channel(LOOK_CHANNEL)
      .on("broadcast", { event: "changed" }, ({ payload }) => state.rooms.some((r) => r.id === payload?.room) && reloadRooms())
      .subscribe();
    const onVisible = () => document.visibilityState === "visible" && reloadRooms();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(ch);
      supabase.removeChannel(look);
    };
  }, [userId]);
}

// ---------- server calls ----------
const msg = (e: { message: string } | null) => (e ? e.message.replace(/^.*?:\s(?=[A-Z])/, "") : "");

export async function createRoom(name: string, mode: JoinMode, password: string) {
  const { data, error } = await supabase.rpc("create_room", { room_name: name, mode, pass: mode === "password" ? password : null });
  if (error) return { error: msg(error) };
  await reloadRooms();
  await switchRoom(data as string);
  return { id: data as string };
}

/** Join with an invite code, or a listed room by id (with its password if it has one). */
export async function joinRoom(opts: { code?: string; room?: string; password?: string }) {
  const { data, error } = await supabase.rpc("join_room", { code: opts.code ?? null, room: opts.room ?? null, pass: opts.password ?? null });
  if (error) return { error: msg(error) };
  if (!data) return { error: "Wrong password. Check with the room owner and try again." };
  await reloadRooms();
  await switchRoom(data as string);
  return { id: data as string };
}

export type FoundRoom = { id: string; name: string; description: string | null; join_mode: JoinMode; members: number; owner_name: string | null; joined: boolean; color: string | null; icon: string | null; photo_path: string | null };
export async function findRooms(q: string) {
  const { data } = await supabase.rpc("find_rooms", { q });
  return (data ?? []) as FoundRoom[];
}

export async function roomByCode(code: string) {
  const { data } = await supabase.rpc("room_by_code", { code });
  return ((data ?? []) as { id: string; name: string; members: number; color: string | null; icon: string | null; photo_path: string | null }[])[0] ?? null;
}

export async function leaveRoom(id: string) {
  const { error } = await supabase.rpc("leave_room", { room: id });
  if (error) return { error: msg(error) };
  if (state.currentId === id) emit({ currentId: null });
  await reloadRooms();
  return {};
}

export async function deleteRoom(id: string) {
  const { error } = await supabase.rpc("delete_room", { room: id });
  if (error) return { error: msg(error) };
  if (state.currentId === id) emit({ currentId: null });
  await reloadRooms();
  return {};
}

export async function roomCall(fn: string, args: Record<string, unknown>) {
  const { data, error } = await supabase.rpc(fn, args);
  if (error) return { error: msg(error) };
  await reloadRooms();
  return { data };
}

export const inviteLink = (code: string) => `${window.location.origin}/?invite=${code}`;

/** Save the room's name, color, logo and photo, and tell everyone's open tabs to refresh it. */
export async function saveRoomLook(room: string, look: { name: string; color: string | null; icon: string | null; photo_path: string | null }) {
  const r = await roomCall("update_room_look", { room, room_name: look.name, room_color: look.color, room_icon: look.icon, room_photo: look.photo_path });
  if (r.error) return r;
  // the room list listener (useRoomsLive) already has this channel open on every page
  const ch = supabase.getChannels().find((c) => c.topic === `realtime:${LOOK_CHANNEL}`);
  ch?.send({ type: "broadcast", event: "changed", payload: { room } });
  return r;
}
