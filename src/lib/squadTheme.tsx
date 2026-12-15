"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { setTracks, stopMusic } from "@/lib/sound";
import { supabase } from "@/lib/supabase";

// The squad's look: backgrounds, music and daily quotes. Only the admin can change it (RLS + storage
// policies on the "theme" bucket); everyone else sees it and can turn the wallpaper or music off on their device.

export const BUCKET = "theme";

export type Media = {
  id: string;
  kind: "background" | "music";
  path: string;
  mime: string;
  title: string;
  artist: string;
  credit: string;
  bytes: number;
  created_at: string;
};
export type Quote = { id: string; body: string; author: string; created_at: string; created_by: string | null };
export type SiteTheme = { background_id: string | null; scope: "home" | "everywhere"; dim: number; show_quote: boolean };

export const DEFAULT_SITE: SiteTheme = { background_id: null, scope: "home", dim: 0.45, show_quote: true };

/** Shown until the admin adds her own quotes. Written for the app, so there's nobody to misquote. */
export const STARTER_QUOTES: { body: string; author: string }[] = [
  { body: "Small steps every day add up to big grades.", author: "Mochi" },
  { body: "You don't have to be perfect. You just have to start.", author: "Mochi" },
  { body: "One more page, then a snack.", author: "Mochi" },
  { body: "Future you is already saying thank you.", author: "Mochi" },
  { body: "Hard topics get easier the second time, and easier still the third.", author: "Mochi" },
  { body: "Rest is part of studying, not a break from it.", author: "Mochi" },
  { body: "Ask your squad. Nobody gets it all alone.", author: "Mochi" },
  { body: "Done is better than perfect. Hit start.", author: "Mochi" },
  { body: "Every card you flip is a point for future you.", author: "Mochi" },
  { body: "You've handled hard days before. You'll handle this one too.", author: "Mochi" },
];

// ---------- size limits (Supabase free plan: 1 GB storage, 5 GB of downloads a month) ----------
export const LIMITS = {
  image: 600 * 1024, // photos are resized to 1920px and saved as WebP, which lands well under this
  gif: 6 * 1024 * 1024,
  video: 12 * 1024 * 1024,
  music: 12 * 1024 * 1024,
  total: 100 * 1024 * 1024, // per room: every room shares the 1 GB free plan
};

export function fileUrl(path: string) {
  return supabase.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
}
export const isVideo = (m: Media | null | undefined) => !!m && m.mime.startsWith("video/");

/** Same quote for everyone all day, a new one at local midnight. */
export function todaysQuote(quotes: { body: string; author: string }[], date = new Date()) {
  const list = quotes.length ? quotes : STARTER_QUOTES;
  const day = Math.floor(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 864e5);
  return list[day % list.length];
}

// ---------- per-device choices ----------
const WALL_KEY = "sb-wallpaper";
const MUSIC_KEY = "sb-squad-music";
const DEVICE_EVENT = "sb-device-theme";
export type DevicePrefs = { wallpaper: boolean; music: boolean };
export function readDevice(): DevicePrefs {
  if (typeof window === "undefined") return { wallpaper: true, music: true };
  return { wallpaper: localStorage.getItem(WALL_KEY) !== "off", music: localStorage.getItem(MUSIC_KEY) !== "off" };
}
export function setDevice(patch: Partial<DevicePrefs>) {
  if (patch.wallpaper !== undefined) localStorage.setItem(WALL_KEY, patch.wallpaper ? "on" : "off");
  if (patch.music !== undefined) localStorage.setItem(MUSIC_KEY, patch.music ? "on" : "off");
  window.dispatchEvent(new Event(DEVICE_EVENT));
}
export function useDevicePrefs() {
  const [p, setP] = useState<DevicePrefs>({ wallpaper: true, music: true });
  useEffect(() => {
    const read = () => setP(readDevice());
    read();
    window.addEventListener(DEVICE_EVENT, read);
    window.addEventListener("storage", read);
    return () => {
      window.removeEventListener(DEVICE_EVENT, read);
      window.removeEventListener("storage", read);
    };
  }, []);
  return p;
}

// ---------- shared state ----------
type Squad = {
  roomId: string;
  ready: boolean;
  site: SiteTheme;
  /** What's saved for everyone, without the admin's unsaved preview. */
  savedSite: SiteTheme;
  media: Media[];
  quotes: Quote[];
  background: Media | null;
  quote: { body: string; author: string };
  reload: () => Promise<void>;
  /** Show changes on this screen before they're saved (admin preview). */
  preview: (patch: Partial<SiteTheme> | null) => void;
};
const Ctx = createContext<Squad | null>(null);
export const useSquadTheme = () => useContext(Ctx)!;

export function SquadThemeProvider({ roomId, children }: { roomId: string; children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [saved, setSaved] = useState<SiteTheme>(DEFAULT_SITE);
  const [draft, setDraft] = useState<Partial<SiteTheme> | null>(null);
  const [media, setMedia] = useState<Media[]>([]);
  const [quotes, setQuotes] = useState<Quote[]>([]);
  const device = useDevicePrefs();

  const reload = useCallback(async () => {
    const [t, m, q] = await Promise.all([
      supabase.from("site_theme").select("background_id, scope, dim, show_quote").eq("room_id", roomId).maybeSingle(),
      supabase.from("theme_media").select("*").eq("room_id", roomId).order("created_at"),
      supabase.from("daily_quotes").select("*").eq("room_id", roomId).order("created_at"),
    ]);
    if (t.data) setSaved(t.data as SiteTheme);
    if (m.data) setMedia(m.data as Media[]);
    if (q.data) setQuotes(q.data as Quote[]);
    setReady(true);
  }, [roomId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reload();
    // the admin changed the look: everyone's open page follows along
    const ch = supabase
      .channel(`room-theme-${roomId}`)
      .on("postgres_changes", { event: "UPDATE", schema: "public", table: "site_theme", filter: `room_id=eq.${roomId}` }, () => reload())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [roomId, reload]);

  // feed the uploaded songs to the music player in Sounds, unless music is off on this device
  useEffect(() => {
    if (!device.music) {
      stopMusic();
      setTracks([]);
      return;
    }
    setTracks(
      media
        .filter((x) => x.kind === "music")
        .map((x) => ({ id: x.id, title: x.title || "Untitled", artist: x.artist, src: fileUrl(x.path), credit: x.credit || undefined })),
    );
  }, [media, device.music]);

  const site = draft ? { ...saved, ...draft } : saved;
  const background = media.find((x) => x.id === site.background_id && x.kind === "background") ?? null;

  return (
    <Ctx.Provider value={{ roomId, ready, site, savedSite: saved, media, quotes, background, quote: todaysQuote(quotes), reload, preview: setDraft }}>
      {children}
    </Ctx.Provider>
  );
}

// ---------- the background itself ----------
/** A picture, GIF or muted looping video that fills its parent. */
export function BackdropMedia({ media, className = "" }: { media: Media; className?: string }) {
  const url = fileUrl(media.path);
  const [still, setStill] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const f = () => setStill(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);
  if (isVideo(media))
    return (
      <video
        key={url}
        src={url}
        className={`absolute inset-0 size-full object-cover ${className}`}
        autoPlay={!still}
        loop
        muted
        playsInline
        preload="auto"
        aria-hidden
      />
    );
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={url} alt="" aria-hidden className={`absolute inset-0 size-full object-cover ${className}`} />;
}
