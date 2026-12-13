"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { RealtimeChannel, Session } from "@supabase/supabase-js";
import { CritterFace, isCritter } from "@/components/Critters";
import { Icon, type IconName } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { ModeToggle } from "@/components/ThemePicker";
import { Tour } from "@/components/Tour";
import { useSession } from "@/lib/auth";
import { markSeen, noteMemberIds } from "@/lib/data";
import { AWAY_AFTER, type Buddy, type MyStatus, TIMER_EVENT, readMyStatus } from "@/lib/presence";
import { registerSW } from "@/lib/push";
import { supabase } from "@/lib/supabase";
import { BackdropMedia, SquadThemeProvider, useDevicePrefs, useSquadTheme } from "@/lib/squadTheme";
import { useUnread } from "@/lib/unread";
import { useTheme } from "@/lib/theme";

export type Profile = {
  id: string;
  display_name: string | null;
  avatar_url: string | null;
  avatar_emoji: string | null;
  accent: string | null;
  weekly_goal: number;
  member: boolean;
  is_admin: boolean;
  notify: "all" | "mentions" | "off";
  streak_reminder: boolean;
  reminder_hour: number;
  quiet_start: number | null;
  quiet_end: number | null;
  tour_done: boolean;
};

const PROFILE_COLS = "id, display_name, avatar_url, avatar_emoji, accent, weekly_goal, member, is_admin, notify, streak_reminder, reminder_hour, quiet_start, quiet_end, tour_done";
export const INVITE_KEY = "sb-invite";
const SIDEBAR_KEY = "sb-sidebar";

const NAV: { href: string; icon: IconName; label: string; mobile: string | null; admin?: boolean }[] = [
  { href: "/home", icon: "home", label: "Home", mobile: "Home" },
  { href: "/timer", icon: "timer", label: "Focus timer", mobile: "Focus" },
  { href: "/room", icon: "room", label: "Study call", mobile: null },
  { href: "/chat", icon: "chat", label: "Group chat", mobile: null },
  { href: "/notes", icon: "notes", label: "Notes", mobile: null },
  { href: "/flashcards", icon: "cards", label: "Flashcards", mobile: "Flashcards" },
  { href: "/quizzes", icon: "quiz", label: "Quizzes", mobile: "Quizzes" },
  { href: "/schedule", icon: "calendar", label: "Schedule", mobile: null },
  { href: "/leaderboard", icon: "trophy", label: "Leaderboard", mobile: null },
  { href: "/progress", icon: "chart", label: "Progress", mobile: null },
  { href: "/profile", icon: "user", label: "Profile", mobile: null },
  { href: "/theme", icon: "image", label: "Squad theme", mobile: null, admin: true },
];

type Me = { session: Session; profile: Profile; name: string; reloadProfile: () => Promise<void>; buddies: Buddy[] };
const Ctx = createContext<Me | null>(null);
export const useMe = () => useContext(Ctx)!;

export function Avatar({
  name,
  url,
  emoji,
  size = 40,
  accent,
}: {
  name: string;
  url?: string | null;
  emoji?: string | null;
  size?: number;
  accent?: string | null;
}) {
  const bg = accent || "var(--accent)";
  if (isCritter(emoji)) return <CritterFace id={emoji!} size={size} bg={`color-mix(in oklab, ${bg} 30%, white)`} />;
  if (emoji)
    return (
      <div
        className="grid shrink-0 place-items-center rounded-full"
        style={{ width: size, height: size, fontSize: size * 0.55, background: `color-mix(in oklab, ${bg} 28%, white)`, boxShadow: `inset 0 0 0 2px ${bg}` }}
      >
        {emoji}
      </div>
    );
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" className="shrink-0 rounded-full border-2 object-cover" style={{ borderColor: bg, width: size, height: size }} />;
  return (
    <div className="grid shrink-0 place-items-center rounded-full font-display font-bold text-white" style={{ width: size, height: size, background: bg, fontSize: size * 0.42 }}>
      {name[0]?.toUpperCase() || "?"}
    </div>
  );
}

function JoinSquad({ onJoined }: { onJoined: () => Promise<void> }) {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const tryJoin = useCallback(
    async (c: string) => {
      setBusy(true);
      setError("");
      const { data, error } = await supabase.rpc("join_squad", { code: c });
      if (error || !data) {
        localStorage.removeItem(INVITE_KEY);
        setError(error ? error.message : "That code doesn't match. Ask your friend for the latest one!");
        setBusy(false);
        return;
      }
      localStorage.removeItem(INVITE_KEY);
      await onJoined();
    },
    [onJoined],
  );

  // came from an invite link? join automatically
  useEffect(() => {
    const saved = localStorage.getItem(INVITE_KEY);
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setCode(saved);
      tryJoin(saved);
    }
  }, [tryJoin]);

  return (
    <div className="grid min-h-screen place-items-center p-5">
      <div className="card w-full max-w-md p-8 text-center">
        <div className="floaty mx-auto w-fit"><Mascot size={80} mood="wow" /></div>
        <h1 className="mt-4 font-display text-3xl font-bold">Got an invite code?</h1>
        <p className="mt-2 text-muted">Study Buddies is just for our squad. Ask a friend who&apos;s already in for the code or their invite link.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            tryJoin(code);
          }}
          className="mt-6 space-y-3"
        >
          <input
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="ABC123"
            maxLength={12}
            className="input text-center font-display text-2xl font-bold tracking-[0.3em]"
            autoFocus
          />
          <button disabled={busy || !code.trim()} className="btn btn-primary w-full disabled:opacity-60">
            {busy ? "Checking..." : "Join the squad"}
          </button>
        </form>
        {error && <p className="mt-3 rounded-2xl bg-peach p-3 text-sm font-semibold">{error}</p>}
        <button onClick={() => supabase.auth.signOut()} className="mt-6 text-sm font-semibold text-muted underline">
          Use a different Google account
        </button>
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const { session, loading } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState("");
  const { accent } = useTheme();
  const saved = useRef<string | null>(null);
  const userId = session?.user.id;
  const [buddies, setBuddies] = useState<Buddy[]>([]);
  const unread = useUnread(userId, !!profile?.member, path);
  const [mini, setMini] = useState(() => typeof window !== "undefined" && localStorage.getItem(SIDEBAR_KEY) === "mini");
  const toggleMini = () => {
    setMini((m) => {
      localStorage.setItem(SIDEBAR_KEY, m ? "full" : "mini");
      return !m;
    });
  };

  useEffect(() => {
    // keeps notifications working for people who turned them on
    registerSW()?.catch(() => {});
  }, []);

  useEffect(() => {
    if (!loading && !session) router.replace("/" + window.location.search + window.location.hash);
  }, [loading, session, router]);

  const reloadProfile = useCallback(async () => {
    if (!userId) return;
    const { data, error } = await supabase.from("profiles").select(PROFILE_COLS).eq("id", userId).single();
    if (error) setProfileError(error.message);
    else {
      setProfile(data as Profile);
      saved.current = data.accent ?? null;
    }
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    reloadProfile();
  }, [reloadProfile]);

  // Remember the chosen color on the profile so friends see it on the leaderboard.
  useEffect(() => {
    if (!userId || !profile?.member || saved.current === accent) return;
    const t = setTimeout(() => {
      saved.current = accent;
      supabase.from("profiles").update({ accent }).eq("id", userId).then();
    }, 800);
    return () => clearTimeout(t);
  }, [accent, userId, profile?.member]);

  // Tell the squad what you're doing (studying, on a break, online or sleeping) while the site is open.
  // The channel lives as long as the app is open. Phones (iOS Safari above all) kill the socket when the
  // tab is in the background or the screen locks, and the server forgets you then, so every time the
  // channel joins again we track again, and if it ends up closed we build a fresh one.
  const isMember = !!profile?.member;
  const pName = profile?.display_name || "Friend";
  const pAvatar = profile?.avatar_url ?? null;
  const pEmoji = profile?.avatar_emoji ?? null;
  const pAccent = profile?.accent ?? null;
  const meInfo = useRef({ name: pName, avatar: pAvatar, emoji: pEmoji, accent: pAccent });
  const pushRef = useRef<(force?: boolean) => void>(() => {});
  const [myStatus, setMyStatus] = useState<MyStatus>({ status: "online", subject: "", endAt: null });
  useEffect(() => {
    if (!userId || !isMember) return;
    let alive = true;
    let ch: RealtimeChannel | null = null;
    let joined = false;
    let last = "";
    let lastInput = Date.now();
    let badChecks = 0;
    let rebuilding = false;
    let seenAt = 0;

    // "Last seen": while you're here, save the time about once a minute (the server ignores extra calls).
    const seen = (force = false) => {
      if (!force && Date.now() - seenAt < 60_000) return;
      seenAt = Date.now();
      markSeen();
    };

    const status = () => readMyStatus(document.visibilityState === "hidden" || Date.now() - lastInput > AWAY_AFTER);
    const push = (force = false) => {
      const st = status();
      setMyStatus((prev) => (prev.status === st.status && prev.subject === st.subject && prev.endAt === st.endAt ? prev : st));
      if (!ch || !joined) return;
      const me = { ...meInfo.current, ...st };
      const key = JSON.stringify(me);
      if (key === last && !force) return;
      last = key;
      ch.track(me).then((r) => {
        if (r !== "ok") last = ""; // try again on the next tick
      });
    };
    pushRef.current = push;

    const connect = () => {
      const c = supabase.channel("squad", { config: { presence: { key: userId } } });
      ch = c;
      joined = false;
      c.on("presence", { event: "sync" }, () => {
        const state = c.presenceState<Omit<Buddy, "key">>();
        setBuddies(Object.entries(state).map(([key, metas]) => ({ key, ...metas[metas.length - 1] })));
        noteMemberIds(Object.keys(state));
      }).subscribe((s) => {
        if (!alive || ch !== c) return;
        if (s === "SUBSCRIBED") {
          joined = true;
          badChecks = 0;
          last = ""; // a re-join starts with an empty presence on the server: always track again
          push(true);
          seen(true);
        } else {
          joined = false;
        }
      });
    };

    // A closed channel never comes back by itself; an errored one retries, but give up on it after ~15s.
    const rebuild = async () => {
      if (rebuilding || !ch) return;
      rebuilding = true;
      const old = ch;
      ch = null;
      joined = false;
      await Promise.race([supabase.removeChannel(old), new Promise((r) => setTimeout(r, 3000))]);
      rebuilding = false;
      // supabase hands back an existing channel with the same name, so wait until the old one is gone
      if (supabase.getChannels().includes(old)) {
        ch = old;
        badChecks = 0;
        return;
      }
      if (alive) connect();
    };
    const check = () => {
      if (!ch || rebuilding) return;
      const st = ch.state as string;
      if (st === "joined" || st === "joining") badChecks = 0;
      else badChecks++;
      if (st === "closed" || badChecks >= 3) rebuild();
      else {
        push();
        if (joined) seen();
      }
    };

    connect();
    const onChange = () => push();
    const onInput = () => {
      const wasAway = Date.now() - lastInput > AWAY_AFTER;
      lastInput = Date.now();
      if (wasAway) push();
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") {
        seen(true); // leaving: this is likely the last time friends see you
        return push();
      }
      lastInput = Date.now();
      // back from the background: check the socket right away instead of waiting for the next tick
      supabase.realtime.connect();
      check();
      push(true);
    };
    window.addEventListener(TIMER_EVENT, onChange);
    window.addEventListener("storage", onChange);
    window.addEventListener("pointerdown", onInput, { passive: true });
    window.addEventListener("keydown", onInput);
    window.addEventListener("online", onVisible);
    window.addEventListener("pageshow", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    const poll = setInterval(check, 5000); // also catches a round ending while you're on another page
    return () => {
      alive = false;
      clearInterval(poll);
      window.removeEventListener(TIMER_EVENT, onChange);
      window.removeEventListener("storage", onChange);
      window.removeEventListener("pointerdown", onInput);
      window.removeEventListener("keydown", onInput);
      window.removeEventListener("online", onVisible);
      window.removeEventListener("pageshow", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      if (ch) supabase.removeChannel(ch);
    };
  }, [userId, isMember]);

  // Name, photo or color changed: tell the squad without rebuilding the channel.
  useEffect(() => {
    meInfo.current = { name: pName, avatar: pAvatar, emoji: pEmoji, accent: pAccent };
    pushRef.current();
  }, [pName, pAvatar, pEmoji, pAccent]);

  // You always see yourself, even while the connection is coming back.
  const everyone = useMemo(() => {
    if (!userId || !isMember || buddies.some((b) => b.key === userId)) return buddies;
    return [...buddies, { key: userId, name: pName, avatar: pAvatar, emoji: pEmoji, accent: pAccent, ...myStatus }];
  }, [buddies, userId, isMember, pName, pAvatar, pEmoji, pAccent, myStatus]);

  if (loading || !session || !profile) {
    return (
      profileError ? (
        <div className="grid min-h-screen place-items-center p-6 text-center">
          <div>
            <div className="mx-auto w-fit"><Mascot size={72} mood="sleepy" /></div>
            <p className="mt-4 max-w-sm text-sm text-muted">
              Couldn&apos;t load your profile ({profileError}).{" "}
              <button className="font-bold text-accent-ink underline" onClick={() => location.reload()}>Try again</button>
            </p>
          </div>
        </div>
      ) : (
        <div className="flex min-h-screen" aria-busy="true" aria-label="Loading">
          <div className="hidden w-64 shrink-0 flex-col gap-3 border-r-[1.5px] border-line bg-surface p-5 md:flex">
            <div className="mb-4 flex items-center gap-2.5"><div className="rounded-2xl bg-softer p-1"><Mascot size={34} /></div><div className="skeleton h-5 w-28" /></div>
            {Array.from({ length: 9 }, (_, i) => <div key={i} className="skeleton h-9 rounded-2xl" />)}
          </div>
          <div className="flex-1 space-y-5 px-5 pt-20 sm:px-10">
            <div className="skeleton h-48 rounded-[1.5rem]" />
            <div className="grid gap-4 sm:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-24 rounded-[1.5rem]" />)}</div>
            <div className="skeleton h-64 rounded-[1.5rem]" />
          </div>
        </div>
      )
    );
  }

  if (!profile.member) return <JoinSquad onJoined={reloadProfile} />;

  const name = profile.display_name || session.user.email?.split("@")[0] || "friend";

  const nav = NAV.filter((n) => !n.admin || profile.is_admin);

  return (
    <Ctx.Provider value={{ session, profile, name, reloadProfile, buddies: everyone }}>
     <SquadThemeProvider enabled>
      <Wallpaper />
      <div className="flex min-h-screen">
        <aside
          className={`sticky top-0 hidden h-screen shrink-0 flex-col overflow-y-auto overflow-x-hidden border-r-[1.5px] border-line bg-surface transition-[width] duration-200 md:flex ${mini ? "w-[84px] px-3 py-5" : "w-64 p-5"}`}
        >
          <div className={`mb-6 flex items-center ${mini ? "flex-col gap-3" : "gap-2"}`}>
            <Link href="/home" className="flex min-w-0 items-center gap-2.5" title="Home">
              <div className="rounded-2xl bg-softer p-1"><Mascot size={34} /></div>
              {!mini && <span className="truncate font-display text-lg font-bold">study buddies</span>}
            </Link>
            <button
              onClick={toggleMini}
              aria-label={mini ? "Expand sidebar" : "Collapse sidebar"}
              title={mini ? "Expand sidebar" : "Collapse sidebar"}
              className={`grid size-9 place-items-center rounded-xl text-muted transition hover:bg-softer hover:text-ink ${mini ? "" : "ml-auto"}`}
            >
              <Icon name="sidebar" size={20} />
            </button>
          </div>
          <nav className="flex flex-col gap-0.5">
            {nav.map((n) => (
              <Link
                key={n.label}
                href={n.href}
                title={mini ? n.label : undefined}
                aria-label={mini ? n.label : undefined}
                className={`relative flex items-center gap-3 rounded-2xl py-2.5 font-semibold transition ${mini ? "justify-center px-0" : "px-4"} ${
                  path === n.href ? "bg-soft text-accent-ink" : "text-muted hover:bg-softer hover:text-ink"
                }`}
              >
                <Icon name={n.icon} />
                {!mini && n.label}
                {n.href === "/chat" && unread > 0 && <Badge n={unread} className={mini ? "absolute right-2 top-0.5" : "ml-auto"} />}
              </Link>
            ))}
          </nav>
          <button
            onClick={() => supabase.auth.signOut()}
            title={mini ? "Sign out" : undefined}
            aria-label={mini ? "Sign out" : undefined}
            className={`mt-auto rounded-2xl py-2.5 text-left font-semibold text-muted hover:bg-softer ${mini ? "px-0" : "px-4"}`}
          >
            <span className={`flex items-center gap-3 ${mini ? "justify-center" : ""}`}><Icon name="logout" />{!mini && " Sign out"}</span>
          </button>
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex items-center gap-3 px-5 pt-5 sm:px-10">
            <Link href="/home" className="flex items-center gap-2 md:hidden">
              <Mascot size={34} />
              <span className="font-display text-lg font-bold">study buddies</span>
            </Link>
            <div className="ml-auto flex items-center gap-2">
              <ModeToggle />
              <Link href="/profile" aria-label="Your profile" className="rounded-full transition hover:scale-105">
                <Avatar name={name} url={profile.avatar_url} emoji={profile.avatar_emoji} />
              </Link>
            </div>
          </header>
          <main className="flex-1 px-5 pb-28 pt-4 sm:px-10 md:pb-10">{children}</main>
        </div>

        <MobileNav path={path} unread={unread} nav={nav} />
        <Tour name={name} userId={session.user.id} doneOnAccount={profile.tour_done} />
      </div>
     </SquadThemeProvider>
    </Ctx.Provider>
  );
}

function Badge({ n, className = "" }: { n: number; className?: string }) {
  return <span className={`grid h-5 min-w-5 place-items-center rounded-full bg-[#f05a5a] px-1.5 text-[11px] font-bold leading-none text-white ${className}`}>{n > 99 ? "99+" : n}</span>;
}

/** The admin's background behind every page, when she picks "Everywhere". Faded so pages stay readable. */
function Wallpaper() {
  const { site, background } = useSquadTheme();
  const device = useDevicePrefs();
  if (!background || site.scope !== "everywhere" || !device.wallpaper) return null;
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden>
      <BackdropMedia media={background} />
      <div className="absolute inset-0 bg-bg" style={{ opacity: 0.55 + site.dim * 0.4 }} />
    </div>
  );
}

function MobileNav({ path, unread, nav }: { path: string; unread: number; nav: typeof NAV }) {
  const [open, setOpen] = useState(false);
  const extra = nav.filter((n) => !n.mobile);
  const inMore = extra.some((n) => n.href === path);
  return (
    <>
      {open && (
        <div className="fixed inset-0 z-30 bg-black/30 md:hidden" onClick={() => setOpen(false)}>
          <div className="card absolute inset-x-3 bottom-20 grid grid-cols-3 gap-2 p-3" onClick={(e) => e.stopPropagation()}>
            {extra.map((n) => (
              <Link
                key={n.label}
                href={n.href}
                onClick={() => setOpen(false)}
                className={`relative flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-center text-xs font-bold ${path === n.href ? "bg-soft text-accent-ink" : "text-muted hover:bg-softer"}`}
              >
                <Icon name={n.icon} size={24} />
                {n.href === "/chat" && unread > 0 && <Badge n={unread} className="absolute right-3 top-2" />}
                {n.label}
              </Link>
            ))}
            <button onClick={() => supabase.auth.signOut()} className="flex flex-col items-center gap-1 rounded-2xl px-2 py-3 text-xs font-bold text-muted hover:bg-softer">
              <Icon name="logout" size={24} />
              Sign out
            </button>
          </div>
        </div>
      )}
      <nav className="fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-full border-[1.5px] border-line bg-surface/95 p-1.5 shadow-lg backdrop-blur md:hidden">
        {nav.filter((n) => n.mobile).map((n) => (
          <Link key={n.label} href={n.href} onClick={() => setOpen(false)} className={`relative flex flex-1 flex-col items-center rounded-full py-1.5 text-[11px] font-bold ${path === n.href ? "bg-soft text-accent-ink" : "text-muted"}`}>
            <Icon name={n.icon} size={22} />
            {n.mobile}
          </Link>
        ))}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-label={unread > 0 && !open ? `More, ${unread} unread chat message${unread === 1 ? "" : "s"}` : "More"}
          className={`relative flex flex-1 flex-col items-center rounded-full py-1.5 text-[11px] font-bold ${open || inMore ? "bg-soft text-accent-ink" : "text-muted"}`}
        >
          <Icon name={open ? "close" : "more"} size={22} />
          {unread > 0 && !open && <span className="absolute right-[26%] top-1 h-2.5 w-2.5 rounded-full bg-[#f05a5a] ring-2 ring-surface" />}
          More
        </button>
      </nav>
    </>
  );
}
