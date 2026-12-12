// Our own reactions and stickers, all drawn here (no emoji fonts). Mochi follows the theme color.
import type { ReactNode } from "react";

const INK = "#2b2733";
const BLUSH = "#f7b6c2";
const OUT = "var(--accent-ink)";

type Mood = "happy" | "laugh" | "cry" | "wow" | "sleepy" | "sweat" | "bow" | "love";

function Eyes({ mood }: { mood: Mood }) {
  switch (mood) {
    case "laugh":
    case "bow":
      return (
        <>
          <path d="M20 39q4-5 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M36 39q4-5 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </>
      );
    case "sleepy":
      return (
        <>
          <path d="M20 38q4 3 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M36 38q4 3 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
        </>
      );
    case "love":
      return (
        <>
          <path d="M24 42l-4.5-4.3a2.6 2.6 0 0 1 4.5-2.6 2.6 2.6 0 0 1 4.5 2.6z" fill="#f05a7e" />
          <path d="M40 42l-4.5-4.3a2.6 2.6 0 0 1 4.5-2.6 2.6 2.6 0 0 1 4.5 2.6z" fill="#f05a7e" />
        </>
      );
    case "cry":
      return (
        <>
          <path d="M20 37.5q4 2.5 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M36 37.5q4 2.5 8 0" stroke={INK} strokeWidth="2.6" fill="none" strokeLinecap="round" />
          <path d="M22 40c-1 4-1.5 8-1 12" stroke="#7cc4f2" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M42 40c1 4 1.5 8 1 12" stroke="#7cc4f2" strokeWidth="3" fill="none" strokeLinecap="round" />
        </>
      );
    default: {
      const r = mood === "wow" ? 3.8 : 3;
      return (
        <>
          <circle cx="24" cy="38" r={r} fill={INK} />
          <circle cx="40" cy="38" r={r} fill={INK} />
          <circle cx="25" cy="37" r="1.1" fill="white" />
          <circle cx="41" cy="37" r="1.1" fill="white" />
        </>
      );
    }
  }
}

function Mouth({ mood }: { mood: Mood }) {
  switch (mood) {
    case "laugh":
      return <path d="M27 44h10q0 7-5 7t-5-7z" fill="#e0546f" stroke={INK} strokeWidth="2" strokeLinejoin="round" />;
    case "wow":
      return <ellipse cx="32" cy="47" rx="2.8" ry="3.4" fill={INK} />;
    case "cry":
      return <path d="M28 48q4-4 8 0" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />;
    case "sweat":
      return <path d="M27 47q1.7-1.6 3.3 0t3.3 0 3.4 0" stroke={INK} strokeWidth="2" fill="none" strokeLinecap="round" />;
    case "sleepy":
      return <ellipse cx="32" cy="46" rx="1.8" ry="1.4" fill={INK} />;
    default:
      return <path d="M29 44q3 3 6 0" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />;
  }
}

/** Mochi's head in a 64x64 box. */
function Mochi({ mood, earTilt = 12 }: { mood: Mood; earTilt?: number }) {
  return (
    <g>
      <ellipse cx="22" cy="14" rx="6" ry="13" fill="var(--soft)" stroke={OUT} strokeWidth="2.5" transform={`rotate(${-earTilt} 22 14)`} />
      <ellipse cx="42" cy="14" rx="6" ry="13" fill="var(--soft)" stroke={OUT} strokeWidth="2.5" transform={`rotate(${earTilt} 42 14)`} />
      <ellipse cx="22" cy="15" rx="2.5" ry="8" fill="var(--peach)" transform={`rotate(${-earTilt} 22 15)`} />
      <ellipse cx="42" cy="15" rx="2.5" ry="8" fill="var(--peach)" transform={`rotate(${earTilt} 42 15)`} />
      <ellipse cx="32" cy="40" rx="22" ry="19" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />
      <Eyes mood={mood} />
      <ellipse cx="18" cy="45" rx="4" ry="2.5" fill={BLUSH} opacity="0.85" />
      <ellipse cx="46" cy="45" rx="4" ry="2.5" fill={BLUSH} opacity="0.85" />
      <Mouth mood={mood} />
      {mood === "sweat" && <path d="M51 26c2 3 3 5 3 6.5a3 3 0 0 1-6 0c0-1.5 1-3.5 3-6.5z" fill="#9ad3f5" stroke="#5aa9d8" strokeWidth="1.2" />}
    </g>
  );
}

/* ---------------- reactions ---------------- */

export const REACTIONS = ["happy", "laugh", "cry", "wow", "heart", "done", "fire", "sleepy"] as const;
export type ReactionId = (typeof REACTIONS)[number];
export const REACTION_LABEL: Record<ReactionId, string> = {
  happy: "Happy",
  laugh: "Haha",
  cry: "Sad",
  wow: "Wow",
  heart: "Love it",
  done: "Done!",
  fire: "Let's go",
  sleepy: "Tired",
};

const REACTION_ART: Record<ReactionId, ReactNode> = {
  happy: <Mochi mood="happy" />,
  laugh: <Mochi mood="laugh" earTilt={20} />,
  cry: <Mochi mood="cry" earTilt={30} />,
  wow: <Mochi mood="wow" earTilt={4} />,
  sleepy: (
    <>
      <Mochi mood="sleepy" earTilt={28} />
      <text x="50" y="22" fontSize="11" fontWeight="800" fill={OUT} fontFamily="inherit">z</text>
      <text x="56" y="13" fontSize="8" fontWeight="800" fill={OUT} fontFamily="inherit">z</text>
    </>
  ),
  heart: (
    <>
      <ellipse cx="22" cy="14" rx="5" ry="11" fill="#ffd0dc" stroke="#d8466c" strokeWidth="2.5" transform="rotate(-14 22 14)" />
      <ellipse cx="42" cy="14" rx="5" ry="11" fill="#ffd0dc" stroke="#d8466c" strokeWidth="2.5" transform="rotate(14 42 14)" />
      <path d="M32 58 11 38a11 11 0 0 1 21-12 11 11 0 0 1 21 12z" fill="#ff7096" stroke="#d8466c" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M17 34a6 6 0 0 1 7-5" stroke="white" strokeWidth="2.5" fill="none" strokeLinecap="round" opacity="0.8" />
    </>
  ),
  done: (
    <>
      <ellipse cx="22" cy="13" rx="5" ry="11" fill="#c9f0da" stroke="#2f9e6a" strokeWidth="2.5" transform="rotate(-14 22 13)" />
      <ellipse cx="42" cy="13" rx="5" ry="11" fill="#c9f0da" stroke="#2f9e6a" strokeWidth="2.5" transform="rotate(14 42 13)" />
      <circle cx="32" cy="39" r="20" fill="#5fcf98" stroke="#2f9e6a" strokeWidth="2.5" />
      <path d="M22 39.5l7 7 13-14" stroke="white" strokeWidth="5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </>
  ),
  fire: (
    <>
      <path d="M32 6c3 9 16 15 16 31a16 16 0 0 1-32 0c0-8 4-12 7-16 1 5 3 7 5 8-1-9 1-16 4-23z" fill="#ff9a4d" stroke="#e0602a" strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M32 30c2 5 8 8 8 14a8 8 0 0 1-16 0c0-4 3-7 4-9 1 2 2 3 3 3 0-3 0-5 1-8z" fill="#ffd36b" />
      <circle cx="27" cy="44" r="2.2" fill={INK} />
      <circle cx="37" cy="44" r="2.2" fill={INK} />
      <path d="M30 48.5q2 2 4 0" stroke={INK} strokeWidth="1.8" fill="none" strokeLinecap="round" />
    </>
  ),
};

export function Reaction({ id, size = 22 }: { id: ReactionId; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" role="img" aria-label={REACTION_LABEL[id]} className="shrink-0 overflow-visible">
      {REACTION_ART[id] ?? REACTION_ART.happy}
    </svg>
  );
}

/* ---------------- stickers ---------------- */

export const STICKERS = ["study", "done", "break", "help", "exam", "goodluck", "sleep", "thanks"] as const;
export type StickerId = (typeof STICKERS)[number];
export const STICKER_LABEL: Record<StickerId, string> = {
  study: "Let's study!",
  done: "Done with my task!",
  break: "Break time",
  help: "Help po",
  exam: "Exam tomorrow",
  goodluck: "Good luck!",
  sleep: "Sleeping na",
  thanks: "Thank you!",
};

/** Mochi placed in a 100x100 sticker: head scaled and moved. */
const head = (mood: Mood, x = 18, y = 6, s = 1, tilt = 12, rot = 0) => (
  <g transform={`translate(${x} ${y}) rotate(${rot} 32 40) scale(${s})`}>
    <Mochi mood={mood} earTilt={tilt} />
  </g>
);
const paw = (x: number, y: number) => <ellipse cx={x} cy={y} rx="6.5" ry="5.5" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />;

const STICKER_ART: Record<StickerId, ReactNode> = {
  study: (
    <>
      {head("happy", 18, 2)}
      <path d="M22 70q14-6 28 0v22q-14-6-28 0z" fill="var(--accent)" stroke={OUT} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M50 70q14-6 28 0v22q-14-6-28 0z" fill="var(--soft)" stroke={OUT} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M56 76q8-2 16 0M56 82q8-2 16 0" stroke={OUT} strokeWidth="1.8" strokeLinecap="round" />
      {paw(24, 74)}
      {paw(76, 74)}
    </>
  ),
  done: (
    <>
      {head("laugh", 10, 4, 1, 18)}
      <rect x="62" y="44" width="30" height="40" rx="4" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />
      <rect x="70" y="40" width="14" height="7" rx="2" fill="var(--accent)" stroke={OUT} strokeWidth="2" />
      {[54, 64, 74].map((y) => (
        <g key={y}>
          <path d={`M67 ${y}l3 3 5-6`} stroke="#2f9e6a" strokeWidth="2.6" fill="none" strokeLinecap="round" strokeLinejoin="round" />
          <path d={`M78 ${y}h9`} stroke={OUT} strokeWidth="2" strokeLinecap="round" opacity="0.5" />
        </g>
      ))}
      {paw(62, 68)}
    </>
  ),
  break: (
    <>
      {head("sleepy", 12, 4, 1, 26)}
      <path d="M58 58h28l-3 26a4 4 0 0 1-4 4h-14a4 4 0 0 1-4-4z" fill="#f2c9a0" stroke={OUT} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M86 64h3a6 6 0 0 1 0 12h-4" stroke={OUT} strokeWidth="2.5" fill="none" />
      <path d="M58 64h28" stroke={OUT} strokeWidth="2" opacity="0.4" />
      <path d="M66 52q-3-4 0-8M74 52q-3-4 0-8M82 52q-3-4 0-8" stroke="var(--muted)" strokeWidth="2" fill="none" strokeLinecap="round" />
      {paw(60, 76)}
    </>
  ),
  help: (
    <>
      {head("sweat", 14, 10, 1, 8)}
      <path d="M78 52q4-14 10-22" stroke={OUT} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <ellipse cx="88" cy="27" rx="7" ry="6" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />
      <path d="M83 14l2 4M91 12l-1 4.5M97 17l-3.5 3" stroke={OUT} strokeWidth="2" strokeLinecap="round" />
    </>
  ),
  exam: (
    <>
      {head("sweat", 18, 2, 1, 24)}
      <rect x="20" y="66" width="60" height="26" rx="4" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />
      <text x="50" y="84" textAnchor="middle" fontSize="13" fontWeight="900" fill="#e0546f" fontFamily="inherit">EXAM</text>
      {paw(22, 70)}
      {paw(78, 70)}
    </>
  ),
  goodluck: (
    <>
      {head("laugh", 18, 8, 1, 18)}
      <path d="M14 40l3.5-7 3.5 7-7-4.2h7z" fill="#ffd36b" stroke="#e0a42a" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M82 22l4.5-9 4.5 9-9-5.4h9z" fill="#ffd36b" stroke="#e0a42a" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M86 52l3-6 3 6-6-3.6h6z" fill="var(--accent)" />
      <path d="M22 62q-8-6-10-16" stroke={OUT} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      <path d="M78 62q8-6 10-16" stroke={OUT} strokeWidth="2.5" fill="none" strokeLinecap="round" />
      {paw(12, 44)}
      {paw(88, 44)}
    </>
  ),
  sleep: (
    <>
      <rect x="4" y="58" width="40" height="18" rx="9" fill="#fffdf9" stroke={OUT} strokeWidth="2.5" />
      {head("sleepy", 2, 22, 0.8, 40, -14)}
      <path d="M30 66h56a8 8 0 0 1 8 8v8a6 6 0 0 1-6 6H12a6 6 0 0 1-6-6v-2q12-14 24-14z" fill="var(--soft)" stroke={OUT} strokeWidth="2.5" strokeLinejoin="round" />
      <path d="M40 74q24 6 48 0" stroke={OUT} strokeWidth="2" fill="none" opacity="0.45" strokeLinecap="round" />
      <text x="62" y="44" fontSize="16" fontWeight="900" fill={OUT} fontFamily="inherit">z</text>
      <text x="74" y="32" fontSize="12" fontWeight="900" fill={OUT} fontFamily="inherit">z</text>
      <text x="83" y="22" fontSize="9" fontWeight="900" fill={OUT} fontFamily="inherit">z</text>
    </>
  ),
  thanks: (
    <>
      {head("bow", 18, 14, 1, 34, 14)}
      <path d="M78 26l-4.2-4a2.4 2.4 0 0 1 4.2-2.4 2.4 2.4 0 0 1 4.2 2.4z" fill="#ff7096" />
      <path d="M88 40l-3-2.9a1.8 1.8 0 0 1 3-1.8 1.8 1.8 0 0 1 3 1.8z" fill="#ff7096" />
      {paw(40, 72)}
      {paw(58, 72)}
    </>
  ),
};

export function Sticker({ id, size = 112, label = true }: { id: StickerId; size?: number; label?: boolean }) {
  return (
    <span className="inline-flex flex-col items-center" style={{ width: size }}>
      <svg width={size} height={size} viewBox="0 0 100 100" role="img" aria-label={STICKER_LABEL[id]} className="overflow-visible drop-shadow-sm">
        {STICKER_ART[id] ?? STICKER_ART.study}
      </svg>
      {label && (
        <span className="-mt-1 whitespace-nowrap rounded-full border-2 border-accent-ink bg-surface px-2.5 py-0.5 font-display text-[13px] font-bold text-accent-ink" style={{ fontSize: Math.max(10, size / 9) }}>
          {STICKER_LABEL[id]}
        </span>
      )}
    </span>
  );
}

export const isSticker = (s: unknown): s is StickerId => typeof s === "string" && (STICKERS as readonly string[]).includes(s);
export const isReaction = (s: unknown): s is ReactionId => typeof s === "string" && (REACTIONS as readonly string[]).includes(s);
