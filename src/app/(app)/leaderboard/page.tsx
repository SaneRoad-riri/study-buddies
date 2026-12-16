"use client";

import { useRooms } from "@/lib/room";
import { LoadingList } from "@/components/ui";

import { useMemo, useState } from "react";
import { Avatar, useMe } from "@/components/AppShell";
import { Icon, RankBadge } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { useLeaderboard } from "@/lib/data";
import { fmtMinutes, startOfDay, startOfWeek } from "@/lib/time";

const RANGES = [
  { id: "today", label: "Today" },
  { id: "week", label: "This week" },
  { id: "all", label: "All time" },
] as const;
type RangeId = (typeof RANGES)[number]["id"];

const PODIUM_H = ["h-36", "h-28", "h-20"];
const PODIUM_BG = ["bg-butter", "bg-softer", "bg-peach"];

export default function LeaderboardPage() {
  const { session } = useMe();
  const [range, setRange] = useState<RangeId>("week");
  const since = useMemo(
    () => (range === "today" ? startOfDay() : range === "week" ? startOfWeek() : new Date(0)),
    [range],
  );
  const { rows, loading } = useLeaderboard(since, useRooms().roomId);
  const top = rows.filter((r) => r.minutes > 0).slice(0, 3);
  const podiumOrder = [1, 0, 2].filter((i) => top[i]);
  const max = Math.max(1, ...rows.map((r) => r.minutes));

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-bold">Leaderboard</h1>
          <p className="text-muted">Who studied the most? Updates live as friends finish sessions.</p>
        </div>
        <div className="flex rounded-full border-[1.5px] border-line bg-surface p-1">
          {RANGES.map((r) => (
            <button key={r.id} onClick={() => setRange(r.id)} className={`rounded-full px-4 py-1.5 text-sm font-bold ${range === r.id ? "bg-accent text-on-accent" : "text-muted"}`}>
              {r.label}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="mt-6"><LoadingList rows={5} /></div>
      ) : top.length === 0 ? (
        <div className="card mt-6 grid place-items-center gap-3 p-12 text-center">
          <Mascot size={80} mood="wow" />
          <p className="font-display text-xl font-bold">No study time yet {range === "today" ? "today" : range === "week" ? "this week" : ""}</p>
          <p className="text-muted">Finish a focus session to claim the #1 spot!</p>
        </div>
      ) : (
        <>
          <section className="card mt-6 flex items-end justify-center gap-3 bg-soft px-4 pt-8 sm:gap-6">
            {podiumOrder.map((i) => {
              const r = top[i];
              const name = r.display_name || "Friend";
              return (
                <div key={r.user_id} className="flex w-28 flex-col items-center sm:w-36">
                  {i === 0 && <Icon name="crown" size={34} className="floaty text-[#e0a420]" />}
                  <Avatar name={name} url={r.avatar_url} emoji={r.avatar_emoji} accent={r.accent} size={i === 0 ? 72 : 56} />
                  <p className="mt-2 max-w-full truncate font-bold">{name.split(" ")[0]}</p>
                  <p className="text-sm font-bold text-accent-ink">{fmtMinutes(r.minutes)}</p>
                  <div className={`mt-2 grid w-full place-items-center rounded-t-2xl border-[1.5px] border-b-0 border-line ${PODIUM_H[i]} ${PODIUM_BG[i]}`}><RankBadge rank={i + 1} size={40} /></div>
                </div>
              );
            })}
          </section>

          <ol className="card mt-6 divide-y-[1.5px] divide-line">
            {rows.map((r, i) => {
              const me = r.user_id === session.user.id;
              const name = r.display_name || "Friend";
              return (
                <li key={r.user_id} className={`flex items-center gap-4 px-5 py-3.5 ${me ? "bg-softer" : ""}`}>
                  <span className="grid w-8 place-items-center">{r.minutes > 0 ? <RankBadge rank={i + 1} size={30} /> : <span className="font-display text-lg font-bold text-muted">{i + 1}</span>}</span>
                  <Avatar name={name} url={r.avatar_url} emoji={r.avatar_emoji} accent={r.accent} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{name}{me && <span className="ml-2 rounded-full bg-accent px-2 py-0.5 text-xs text-on-accent">you</span>}</p>
                    <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-softer">
                      <div className="h-full rounded-full" style={{ width: `${(r.minutes / max) * 100}%`, background: r.accent || "var(--accent)" }} />
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="font-display text-lg font-bold">{fmtMinutes(r.minutes)}</p>
                    <p className="text-xs text-muted">{r.sessions} session{r.sessions == 1 ? "" : "s"}</p>
                  </div>
                </li>
              );
            })}
          </ol>
        </>
      )}
    </div>
  );
}
