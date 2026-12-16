"use client";

import { useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { CRITTERS } from "@/components/Critters";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { MySubjects, Notifications } from "@/components/ProfileExtras";
import { DeviceThemePrefs } from "@/components/SquadThemePanel";
import { RoomBadge } from "@/components/Rooms";
import { ThemePicker } from "@/components/ThemePicker";
import { openTour } from "@/components/Tour";
import { useRooms } from "@/lib/room";
import { supabase } from "@/lib/supabase";


export default function ProfilePage() {
  const { session, profile, reloadProfile } = useMe();
  const { room, isRoomAdmin } = useRooms();
  const [name, setName] = useState(profile.display_name ?? "");
  const [emoji, setEmoji] = useState<string | null>(profile.avatar_emoji);
  const [goalH, setGoalH] = useState(Math.round(profile.weekly_goal / 60));
  const [status, setStatus] = useState<"" | "saving" | "saved" | "error">("");
  const [error, setError] = useState("");
  const googlePhoto = (session.user.user_metadata?.avatar_url as string | undefined) ?? profile.avatar_url;

  const dirty = name.trim() !== (profile.display_name ?? "") || emoji !== profile.avatar_emoji || goalH * 60 !== profile.weekly_goal;

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setStatus("saving");
    const { error } = await supabase
      .from("profiles")
      .update({ display_name: name.trim().slice(0, 40), avatar_emoji: emoji, weekly_goal: goalH * 60 })
      .eq("id", session.user.id);
    if (error) {
      setError(error.message);
      setStatus("error");
      return;
    }
    await reloadProfile();
    setStatus("saved");
    setTimeout(() => setStatus(""), 2000);
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-bold">Your profile</h1>
        <p className="text-muted">This is how your friends see you on the leaderboard and in the study call, in every room.</p>
      </div>

      <form onSubmit={save} className="card space-y-7 p-6 sm:p-8">
        <div className="flex items-center gap-4">
          <Avatar name={name || "?"} url={googlePhoto} emoji={emoji} size={72} />
          <div>
            <p className="font-display text-2xl font-bold">{name || "Your name"}</p>
            <p className="text-sm text-muted">{session.user.email}</p>
          </div>
        </div>

        <div>
          <label htmlFor="nick" className="block text-xs font-bold tracking-widest text-muted">NICKNAME</label>
          <input id="nick" value={name} onChange={(e) => setName(e.target.value)} maxLength={40} required className="input mt-2" />
        </div>

        <div>
          <p className="text-xs font-bold tracking-widest text-muted">AVATAR</p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setEmoji(null)}
              className={`rounded-full p-0.5 ring-[3px] transition ${emoji === null ? "ring-accent" : "ring-transparent hover:ring-line"}`}
              title="Use my Google photo"
            >
              <Avatar name={name || "?"} url={googlePhoto} size={44} />
            </button>
            {CRITTERS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => setEmoji(c.id)}
                className={`rounded-full p-0.5 ring-[3px] transition ${emoji === c.id ? "ring-accent" : "ring-transparent hover:ring-line"}`}
                aria-label={`${c.name} avatar`}
                title={c.name}
              >
                <Avatar name="" emoji={c.id} size={52} />
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="flex items-baseline justify-between">
            <label htmlFor="goal" className="text-xs font-bold tracking-widest text-muted">WEEKLY GOAL</label>
            <span className="font-display text-xl font-bold text-accent-ink">{goalH} hours</span>
          </div>
          <input id="goal" type="range" min={1} max={60} value={goalH} onChange={(e) => setGoalH(Number(e.target.value))} className="mt-3 w-full accent-[var(--accent)]" />
          <p className="text-sm text-muted">About {Math.round((goalH * 60) / 7)} minutes a day.</p>
        </div>

        <div className="flex items-center gap-3">
          <button disabled={!dirty || status === "saving" || !name.trim()} className="btn btn-primary disabled:opacity-50">
            {status === "saving" ? "Saving..." : "Save changes"}
          </button>
          {status === "saved" && <span className="font-bold text-accent-ink">Saved!</span>}
          {status === "error" && <span className="text-sm font-semibold text-red-500">{error}</span>}
        </div>
      </form>

      <MySubjects />
      <Notifications />

      <section className="card p-6">
        <h2 className="font-display text-xl font-bold">Theme color</h2>
        <p className="mb-4 text-sm text-muted">Your color also shows next to your name for friends.</p>
        <ThemePicker />
      </section>

      <DeviceThemePrefs />

      <Link href="/rooms/settings" className="card flex items-center gap-4 p-6 transition hover:border-accent">
        {room ? <RoomBadge room={room} size={48} /> : <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-soft text-accent-ink"><Icon name="room" size={24} /></span>}
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-bold">{room?.name ?? "Your room"}</span>
          <span className="text-sm text-muted">{isRoomAdmin ? "Name, photo, color, invite link and people." : "Who's in, and leaving the room."}</span>
        </span>
        <Icon name="chevRight" className="text-muted" />
      </Link>
      <Link href="/rooms" className="card flex items-center gap-4 p-6 transition hover:border-accent">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-soft text-accent-ink"><Icon name="plus" size={24} /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-display text-xl font-bold">Rooms</span>
          <span className="text-sm text-muted">Switch rooms, join friends with a link, or make your own.</span>
        </span>
        <Icon name="chevRight" className="text-muted" />
      </Link>

      <div className="flex flex-wrap gap-2">
        <button onClick={openTour} className="btn btn-ghost w-full sm:w-auto"><Icon name="sparkle" size={18} /> Take the tour again</button>
        <button onClick={() => supabase.auth.signOut()} className="btn btn-ghost w-full sm:w-auto"><Icon name="logout" size={18} /> Sign out</button>
      </div>
    </div>
  );
}
