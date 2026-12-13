"use client";

import { useEffect, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { CRITTERS } from "@/components/Critters";
import { Icon } from "@/components/Icon";
import Link from "next/link";
import { MySubjects, Notifications } from "@/components/ProfileExtras";
import { DeviceThemePrefs } from "@/components/SquadThemePanel";
import { ThemePicker } from "@/components/ThemePicker";
import { openTour } from "@/components/Tour";
import { supabase } from "@/lib/supabase";


function InviteBox() {
  const [code, setCode] = useState<string | null>(null);
  const [copied, setCopied] = useState("");
  const [confirmNew, setConfirmNew] = useState(false);

  useEffect(() => {
    supabase.from("squad").select("invite_code").single().then(({ data }) => setCode(data?.invite_code ?? null));
  }, []);

  const link = code ? `${window.location.origin}/?invite=${code}` : "";
  const message = code
    ? `Come study with me on Study Buddies! We keep each other on track, log our hours, and see who studies the most each week.\n\nJoin here: ${link}\nInvite code: ${code}`
    : "";

  async function copy(text: string, what: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(what);
      setTimeout(() => setCopied(""), 2000);
    } catch {}
  }

  async function regenerate() {
    const { data, error } = await supabase.rpc("new_invite_code");
    if (!error) setCode(data as string);
    setConfirmNew(false);
  }

  return (
    <section className="card bg-soft p-6">
      <h2 className="font-display text-xl font-bold">Invite friends</h2>
      <p className="mt-1 text-sm text-ink/75">Only people with this code can join. Send them the link, or tell them the code after they sign in.</p>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <span className="rounded-2xl bg-surface px-5 py-2.5 font-display text-2xl font-bold tracking-[0.3em]">{code ?? "······"}</span>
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
            The old code will stop working (people already in stay in).{" "}
            <button onClick={regenerate} className="font-bold text-accent-ink underline">Make a new code</button>{" · "}
            <button onClick={() => setConfirmNew(false)} className="text-muted underline">Cancel</button>
          </span>
        ) : (
          <button onClick={() => setConfirmNew(true)} className="font-semibold text-muted underline">Code leaked? Make a new one</button>
        )}
      </div>
    </section>
  );
}

export default function ProfilePage() {
  const { session, profile, reloadProfile } = useMe();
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
        <p className="text-muted">This is how your friends see you on the leaderboard and in the study room.</p>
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

      {profile.is_admin && (
        <Link href="/theme" className="card flex items-center gap-4 p-6 transition hover:border-accent">
          <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-soft text-accent-ink"><Icon name="image" size={24} /></span>
          <span className="min-w-0 flex-1">
            <span className="block font-display text-xl font-bold">Squad theme</span>
            <span className="text-sm text-muted">Backgrounds, music and daily quotes for everyone. Only you can edit.</span>
          </span>
          <Icon name="chevRight" className="text-muted" />
        </Link>
      )}

      {profile.is_admin && <InviteBox />}

      <div className="flex flex-wrap gap-2">
        <button onClick={openTour} className="btn btn-ghost w-full sm:w-auto"><Icon name="sparkle" size={18} /> Take the tour again</button>
        <button onClick={() => supabase.auth.signOut()} className="btn btn-ghost w-full sm:w-auto"><Icon name="logout" size={18} /> Sign out</button>
      </div>
    </div>
  );
}
