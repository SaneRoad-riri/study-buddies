"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { Mascot } from "@/components/Mascot";
import { ModeToggle } from "@/components/ThemePicker";
import { useSession } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

export type Profile = { id: string; display_name: string | null; avatar_url: string | null; accent: string | null };

const NAV = [
  { href: "/home", icon: "🏠", label: "Home" },
  { href: "/timer", icon: "⏱️", label: "Focus timer" },
  { href: "/leaderboard", icon: "🏆", label: "Leaderboard" },
  { href: "/progress", icon: "📈", label: "Progress" },
  { href: null, icon: "📝", label: "Notes" },
  { href: null, icon: "🃏", label: "Flashcards" },
  { href: null, icon: "❓", label: "Quizzes" },
  { href: null, icon: "📅", label: "Schedule" },
  { href: null, icon: "💬", label: "Group chat" },
];

const Ctx = createContext<{ session: Session; profile: Profile | null; name: string } | null>(null);
export const useMe = () => useContext(Ctx)!;

export function Avatar({ name, url, size = 40, accent }: { name: string; url?: string | null; size?: number; accent?: string | null }) {
  if (url)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={url} alt="" width={size} height={size} referrerPolicy="no-referrer" className="shrink-0 rounded-full border-2" style={{ borderColor: accent || "var(--accent)", width: size, height: size }} />;
  return (
    <div className="grid shrink-0 place-items-center rounded-full font-display font-bold text-white" style={{ width: size, height: size, background: accent || "var(--accent)", fontSize: size * 0.42 }}>
      {name[0]?.toUpperCase() || "?"}
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const path = usePathname();
  const { session, loading } = useSession();
  const [profile, setProfile] = useState<Profile | null>(null);
  const { accent } = useTheme();
  const saved = useRef<string | null>(null);

  useEffect(() => {
    if (!loading && !session) router.replace("/" + window.location.search + window.location.hash);
  }, [loading, session, router]);

  useEffect(() => {
    if (!session) return;
    supabase
      .from("profiles")
      .select("id, display_name, avatar_url, accent")
      .eq("id", session.user.id)
      .single()
      .then(({ data }) => {
        setProfile(data);
        saved.current = data?.accent ?? null;
      });
  }, [session]);

  // Remember the chosen color on the profile so friends see it on the leaderboard.
  useEffect(() => {
    if (!session || !profile || saved.current === accent) return;
    const t = setTimeout(() => {
      saved.current = accent;
      supabase.from("profiles").update({ accent }).eq("id", session.user.id).then();
    }, 800);
    return () => clearTimeout(t);
  }, [accent, session, profile]);

  if (loading || !session) {
    return (
      <div className="grid min-h-screen place-items-center">
        <div className="floaty"><Mascot size={72} mood="sleepy" /></div>
      </div>
    );
  }

  const name = profile?.display_name || session.user.email?.split("@")[0] || "friend";

  return (
    <Ctx.Provider value={{ session, profile, name }}>
      <div className="flex min-h-screen">
        <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r-[1.5px] border-line bg-surface p-5 md:flex">
          <Link href="/home" className="mb-8 flex items-center gap-2.5">
            <div className="rounded-2xl bg-softer p-1"><Mascot size={34} /></div>
            <span className="font-display text-xl font-bold">study buddies</span>
          </Link>
          <nav className="flex flex-col gap-1">
            {NAV.map((n) =>
              n.href ? (
                <Link
                  key={n.label}
                  href={n.href}
                  className={`flex items-center gap-3 rounded-2xl px-4 py-2.5 font-semibold transition ${
                    path === n.href ? "bg-soft text-accent-ink" : "text-muted hover:bg-softer hover:text-ink"
                  }`}
                >
                  <span>{n.icon}</span>
                  {n.label}
                </Link>
              ) : (
                <span key={n.label} className="flex items-center gap-3 rounded-2xl px-4 py-2.5 font-semibold text-muted/60" title="Coming soon">
                  <span className="opacity-60">{n.icon}</span>
                  {n.label}
                  <span className="ml-auto rounded-full bg-softer px-2 py-0.5 text-[10px] font-bold tracking-wide">SOON</span>
                </span>
              ),
            )}
          </nav>
          <button onClick={() => supabase.auth.signOut()} className="mt-auto rounded-2xl px-4 py-2.5 text-left font-semibold text-muted hover:bg-softer">
            👋 Sign out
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
              <Avatar name={name} url={profile?.avatar_url} />
            </div>
          </header>
          <main className="flex-1 px-5 pb-28 pt-4 sm:px-10 md:pb-10">{children}</main>
        </div>

        {/* mobile bottom nav */}
        <nav className="fixed inset-x-3 bottom-3 z-20 flex justify-around rounded-full border-[1.5px] border-line bg-surface/95 p-1.5 shadow-lg backdrop-blur md:hidden">
          {NAV.filter((n) => n.href).map((n) => (
            <Link key={n.label} href={n.href!} className={`flex flex-1 flex-col items-center rounded-full py-1.5 text-[11px] font-bold ${path === n.href ? "bg-soft text-accent-ink" : "text-muted"}`}>
              <span className="text-lg leading-none">{n.icon}</span>
              {n.label.split(" ")[0]}
            </Link>
          ))}
        </nav>
      </div>
    </Ctx.Provider>
  );
}
