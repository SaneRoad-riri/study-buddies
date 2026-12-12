"use client";

import { useEffect, useState } from "react";
import { Sticker, type StickerId } from "@/components/Stickers";

const COLORS = ["var(--accent)", "var(--peach)", "var(--mint)", "var(--butter)", "#ff8fab", "#7cc4f2"];

type Piece = { left: number; size: number; color: string; dx: number; rot: number; dur: number; delay: number; round: boolean };

function makePieces(n: number): Piece[] {
  return Array.from({ length: n }, (_, i) => ({
    left: Math.random() * 100,
    size: 6 + Math.random() * 8,
    color: COLORS[i % COLORS.length],
    dx: (Math.random() - 0.5) * 240,
    rot: (Math.random() - 0.5) * 1080,
    dur: 2.2 + Math.random() * 1.8,
    delay: Math.random() * 0.6,
    round: Math.random() < 0.35,
  }));
}

/** Confetti plus a happy Mochi card. Closes by itself, or when tapped. */
export function Celebrate({ title, sub, sticker = "goodluck", onDone }: { title: string; sub?: string; sticker?: StickerId; onDone: () => void }) {
  const [pieces] = useState(() => makePieces(90));
  useEffect(() => {
    const t = setTimeout(onDone, 4200);
    return () => clearTimeout(t);
  }, [onDone]);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center overflow-hidden" role="status" aria-live="polite" onClick={onDone}>
      <div className="pointer-events-none absolute inset-0" aria-hidden>
        {pieces.map((p, i) => (
          <span
            key={i}
            className="confetti-piece"
            style={
              {
                left: `${p.left}%`,
                width: p.size,
                height: p.round ? p.size : p.size * 0.45,
                background: p.color,
                borderRadius: p.round ? 999 : 2,
                "--dx": `${p.dx}px`,
                "--rot": `${p.rot}deg`,
                "--dur": `${p.dur}s`,
                "--delay": `${p.delay}s`,
              } as React.CSSProperties
            }
          />
        ))}
      </div>
      <div className="pop-in card relative mx-6 flex max-w-sm flex-col items-center px-8 py-6 text-center shadow-2xl">
        <div className="floaty"><Sticker id={sticker} size={120} label={false} /></div>
        <p className="mt-2 font-display text-2xl font-bold">{title}</p>
        {sub && <p className="mt-1 text-muted">{sub}</p>}
        <p className="mt-3 text-xs text-muted">Tap anywhere to close</p>
      </div>
    </div>
  );
}
