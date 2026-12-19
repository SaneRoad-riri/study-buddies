"use client";

// Lofi-style moving backgrounds for focus mode. Every scene is drawn here in SVG and animated with CSS,
// so there are no image files to download and nothing copyrighted. Motion stops for people who ask
// their device for reduced motion.

import { useEffect, useState } from "react";

export const SCENES = [
  { id: "rain", label: "Rainy city" },
  { id: "room", label: "Cozy desk" },
  { id: "night", label: "Starry night" },
  { id: "sunset", label: "Sunset hills" },
  { id: "sakura", label: "Cherry blossoms" },
] as const;
export type SceneId = (typeof SCENES)[number]["id"];

/** "plain" = the old soft gradient, a scene id, or "media:<id>" for a room background the admin uploaded. */
export type FocusBg = "plain" | SceneId | `media:${string}`;
const KEY = "sb-focus-bg";
export function loadFocusBg(): FocusBg {
  if (typeof window === "undefined") return "rain";
  return (localStorage.getItem(KEY) as FocusBg | null) ?? "rain";
}
export function saveFocusBg(v: FocusBg) {
  localStorage.setItem(KEY, v);
}

// the same "random" layout on every render and every device
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CSS = `
.lofi * { transform-box: fill-box; }
@keyframes lofi-fall { from { transform: translate(0, -120px); } to { transform: translate(-60px, 1020px); } }
@keyframes lofi-slide { 0% { transform: translateY(0); opacity: 0; } 10% { opacity: .8; } 100% { transform: translateY(260px); opacity: 0; } }
@keyframes lofi-twinkle { 0%, 100% { opacity: .25; } 50% { opacity: 1; } }
@keyframes lofi-glow { 0%, 100% { opacity: .85; } 45% { opacity: 1; } 50% { opacity: .78; } 55% { opacity: .95; } }
@keyframes lofi-steam { 0% { transform: translateY(0) scaleX(1); opacity: 0; } 20% { opacity: .55; } 100% { transform: translateY(-70px) scaleX(1.6); opacity: 0; } }
@keyframes lofi-drift { from { transform: translateX(-420px); } to { transform: translateX(1900px); } }
@keyframes lofi-fly { from { transform: translate(-200px, 0); } to { transform: translate(1900px, -160px); } }
@keyframes lofi-flap { 0%, 100% { transform: scaleY(1); } 50% { transform: scaleY(-.6); } }
@keyframes lofi-bob { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(10px); } }
@keyframes lofi-shoot { 0%, 88% { transform: translate(0, 0); opacity: 0; } 90% { opacity: 1; } 97% { transform: translate(-520px, 260px); opacity: 0; } 100% { opacity: 0; } }
@keyframes lofi-petal { 0% { transform: translate(0, -60px) rotate(0deg); } 25% { transform: translate(40px, 200px) rotate(90deg); } 50% { transform: translate(-20px, 460px) rotate(180deg); } 75% { transform: translate(50px, 720px) rotate(270deg); } 100% { transform: translate(0, 980px) rotate(360deg); } }
@keyframes lofi-sway { 0%, 100% { transform: rotate(-1.2deg); } 50% { transform: rotate(1.2deg); } }
@media (prefers-reduced-motion: reduce) { .lofi * { animation: none !important; } }
`;

function Svg({ children, label }: { children: React.ReactNode; label: string }) {
  return (
    <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice" className="lofi absolute inset-0 size-full" role="img" aria-label={label}>
      {children}
    </svg>
  );
}

function Stars({ n, seed, maxY, color = "#fff6dd" }: { n: number; seed: number; maxY: number; color?: string }) {
  const r = rng(seed);
  return (
    <g fill={color}>
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          cx={r() * 1600}
          cy={r() * maxY}
          r={0.8 + r() * 2}
          style={{ animation: `lofi-twinkle ${2 + r() * 4}s ease-in-out ${-r() * 6}s infinite` }}
        />
      ))}
    </g>
  );
}

function Steam({ x, y }: { x: number; y: number }) {
  return (
    <g fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round">
      {[0, 1, 2].map((i) => (
        <path
          key={i}
          d={`M${x + i * 14 - 14} ${y} q-8 -14 0 -28 q8 -14 0 -28`}
          style={{ animation: `lofi-steam 3.6s ease-out ${i * 1.2}s infinite`, transformOrigin: "bottom" }}
        />
      ))}
    </g>
  );
}

function Plant({ x, y, s = 1 }: { x: number; y: number; s?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <g style={{ animation: "lofi-sway 6s ease-in-out infinite", transformOrigin: "bottom" }} fill="#5f9e7f">
        <ellipse cx="-26" cy="-70" rx="16" ry="42" transform="rotate(-28 -26 -70)" />
        <ellipse cx="24" cy="-74" rx="16" ry="44" transform="rotate(26 24 -74)" />
        <ellipse cx="0" cy="-92" rx="15" ry="48" fill="#76b896" />
      </g>
      <path d="M-40 -30 h80 l-10 60 h-60 z" fill="#e7956f" />
      <rect x="-46" y="-36" width="92" height="14" rx="6" fill="#f3ad88" />
    </g>
  );
}

function Mug({ x, y, color = "#ffd7e0" }: { x: number; y: number; color?: string }) {
  return (
    <g>
      <Steam x={x + 30} y={y - 8} />
      <path d={`M${x + 58} ${y + 14} a18 18 0 1 1 0 34`} fill="none" stroke={color} strokeWidth="9" />
      <rect x={x} y={y} width="62" height="70" rx="12" fill={color} />
      <rect x={x} y={y} width="62" height="12" rx="6" fill="#00000018" />
    </g>
  );
}

// ---------- the scenes ----------

function RainScene() {
  const r = rng(7);
  const buildings = [];
  let x = -20;
  while (x < 1640) {
    const w = 70 + r() * 110;
    const h = 180 + r() * 340;
    const lit = [];
    for (let wy = 900 - h + 26; wy < 860; wy += 34)
      for (let wx = x + 14; wx < x + w - 20; wx += 26)
        if (r() > 0.55) lit.push(<rect key={`${wx}-${wy}`} x={wx} y={wy} width="12" height="16" rx="2" fill="#ffd98a" opacity={0.45 + r() * 0.5} style={r() > 0.85 ? { animation: `lofi-twinkle ${4 + r() * 6}s ease-in-out infinite` } : undefined} />);
    buildings.push(
      <g key={x}>
        <rect x={x} y={900 - h} width={w} height={h} fill={r() > 0.5 ? "#2a2a52" : "#24234a"} />
        {lit}
      </g>,
    );
    x += w + 6;
  }
  const drops = Array.from({ length: 110 }, (_, i) => {
    const dx = r() * 1700;
    const len = 26 + r() * 30;
    return (
      <line
        key={i}
        x1={dx}
        y1={0}
        x2={dx - 4}
        y2={len}
        stroke="#c9d6ff"
        strokeWidth={1.4 + r() * 1.2}
        strokeLinecap="round"
        opacity={0.25 + r() * 0.4}
        style={{ animation: `lofi-fall ${0.7 + r() * 0.6}s linear ${-r() * 2}s infinite` }}
      />
    );
  });
  const beads = Array.from({ length: 14 }, (_, i) => (
    <circle key={i} cx={120 + r() * 1360} cy={60 + r() * 420} r={3 + r() * 4} fill="#e6ecff" opacity=".7" style={{ animation: `lofi-slide ${6 + r() * 8}s ease-in ${-r() * 10}s infinite` }} />
  ));
  return (
    <Svg label="Rain falling on a window over a city at night">
      <defs>
        <linearGradient id="rs-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1f1f45" />
          <stop offset=".6" stopColor="#4a3f7f" />
          <stop offset="1" stopColor="#8a6aa8" />
        </linearGradient>
        <radialGradient id="rs-haze" cx=".5" cy="1" r=".7">
          <stop offset="0" stopColor="#ff9fb8" stopOpacity=".35" />
          <stop offset="1" stopColor="#ff9fb8" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#rs-sky)" />
      <rect width="1600" height="900" fill="url(#rs-haze)" />
      <g transform="translate(0 40)">{buildings}</g>
      <g>{drops}</g>
      <g>{beads}</g>
      {/* window frame and sill */}
      <g fill="#3b2f4f">
        <rect x="0" y="0" width="1600" height="34" />
        <rect x="0" y="0" width="34" height="900" />
        <rect x="1566" y="0" width="34" height="900" />
        <rect x="788" y="0" width="24" height="790" />
        <rect x="0" y="420" width="1600" height="20" />
      </g>
      <rect x="0" y="780" width="1600" height="120" fill="#4b3c63" />
      <rect x="0" y="770" width="1600" height="22" rx="6" fill="#5c4a78" />
      <Plant x={1330} y={740} s={1.15} />
      <Mug x={230} y={700} />
      <g transform="translate(420 712)">
        <rect width="200" height="26" rx="5" fill="#9ec5e8" />
        <rect y="-26" width="180" height="26" rx="5" fill="#f2b8c6" x="10" />
        <rect y="-50" width="160" height="24" rx="5" fill="#fbe29a" x="22" />
      </g>
    </Svg>
  );
}

function RoomScene() {
  const r = rng(21);
  const bulbs = Array.from({ length: 16 }, (_, i) => {
    const x = 60 + i * 98;
    const y = 70 + Math.sin((i / 15) * Math.PI) * 60;
    const c = ["#ffd98a", "#ffb3c7", "#b8e3c9", "#bcd2ff"][i % 4];
    return (
      <g key={i}>
        <circle cx={x} cy={y + 14} r="22" fill={c} opacity=".25" style={{ animation: `lofi-twinkle ${2.5 + r() * 2.5}s ease-in-out ${-r() * 4}s infinite` }} />
        <ellipse cx={x} cy={y + 14} rx="8" ry="11" fill={c} />
      </g>
    );
  });
  return (
    <Svg label="A cozy desk at night with a lamp, a window and fairy lights">
      <defs>
        <radialGradient id="rm-lamp" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#ffd98a" stopOpacity=".75" />
          <stop offset=".5" stopColor="#ffb36b" stopOpacity=".25" />
          <stop offset="1" stopColor="#ffb36b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="rm-win" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1c1d48" />
          <stop offset="1" stopColor="#5b4a8c" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="#2f2848" />
      <rect y="0" width="1600" height="900" fill="#3a3158" opacity=".5" />
      {/* window */}
      <g transform="translate(170 150)">
        <rect width="520" height="420" rx="18" fill="#4b3d6d" />
        <rect x="20" y="20" width="480" height="380" rx="10" fill="url(#rm-win)" />
        <svg x="20" y="20" width="480" height="380" viewBox="0 0 480 380">
          <Stars n={40} seed={3} maxY={300} />
          <circle cx="360" cy="90" r="42" fill="#fff3d6" />
          <path d="M0 330 q80 -60 160 -20 t170 -10 t150 0 v80 h-480z" fill="#2b2a55" />
        </svg>
        <rect x="250" y="20" width="18" height="380" fill="#4b3d6d" />
        <rect x="20" y="200" width="480" height="16" fill="#4b3d6d" />
        <rect x="-20" y="410" width="560" height="26" rx="8" fill="#5c4a78" />
      </g>
      {/* shelf */}
      <g transform="translate(1000 240)">
        <rect width="420" height="18" rx="6" fill="#6b5580" />
        {[0, 1, 2, 3, 4].map((i) => (
          <rect key={i} x={20 + i * 34} y={-[90, 110, 80, 100, 95][i]} width="28" height={[90, 110, 80, 100, 95][i]} rx="4" fill={["#f2b8c6", "#9ec5e8", "#fbe29a", "#b8e3c9", "#d9c2f0"][i]} />
        ))}
        <Plant x={320} y={-30} s={0.75} />
      </g>
      {/* fairy lights */}
      <path d={`M40 70 ${Array.from({ length: 16 }, (_, i) => `L${60 + i * 98} ${70 + Math.sin((i / 15) * Math.PI) * 60}`).join(" ")} L1580 70`} fill="none" stroke="#1d1830" strokeWidth="3" />
      {bulbs}
      {/* lamp glow */}
      <circle cx="1210" cy="560" r="420" fill="url(#rm-lamp)" style={{ animation: "lofi-glow 7s ease-in-out infinite" }} />
      {/* desk */}
      <rect x="0" y="700" width="1600" height="200" fill="#5a4470" />
      <rect x="0" y="690" width="1600" height="26" rx="6" fill="#7a5d8f" />
      {/* lamp */}
      <g transform="translate(1210 690)" fill="#ffcf8a">
        <rect x="-60" y="-14" width="120" height="14" rx="7" fill="#e7a86f" />
        <rect x="-6" y="-170" width="12" height="160" fill="#e7a86f" />
        <path d="M-70 -150 L-40 -230 L40 -230 L70 -150 Z" fill="#ffc6a8" />
        <ellipse cx="0" cy="-150" rx="70" ry="10" fill="#fff0c8" />
      </g>
      {/* laptop */}
      <g transform="translate(330 690)">
        <path d="M-10 0 h300 l-20 -16 h-260 z" fill="#c9c3e0" />
        <rect x="20" y="-200" width="240" height="184" rx="12" fill="#b3abd3" />
        <rect x="34" y="-188" width="212" height="158" rx="6" fill="#ffe3ec" opacity=".9" />
        <rect x="56" y="-160" width="120" height="10" rx="5" fill="#f2b8c6" />
        <rect x="56" y="-136" width="160" height="8" rx="4" fill="#d9c2f0" />
        <rect x="56" y="-118" width="140" height="8" rx="4" fill="#d9c2f0" />
        <rect x="56" y="-100" width="100" height="8" rx="4" fill="#d9c2f0" />
      </g>
      <Mug x={1000} y={620} color="#bcd2ff" />
      <g transform="translate(60 690)">
        <rect y="-26" width="200" height="26" rx="5" fill="#9ec5e8" />
        <rect y="-52" width="180" height="26" rx="5" fill="#f2b8c6" x="12" />
      </g>
    </Svg>
  );
}

function NightScene() {
  return (
    <Svg label="A starry night over quiet hills">
      <defs>
        <linearGradient id="ns-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#14153a" />
          <stop offset=".55" stopColor="#3b3477" />
          <stop offset="1" stopColor="#b57fae" />
        </linearGradient>
        <radialGradient id="ns-moon" cx=".5" cy=".5" r=".5">
          <stop offset="0" stopColor="#fff3d6" stopOpacity=".55" />
          <stop offset="1" stopColor="#fff3d6" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#ns-sky)" />
      <Stars n={140} seed={11} maxY={600} />
      <circle cx="1220" cy="190" r="190" fill="url(#ns-moon)" />
      <circle cx="1220" cy="190" r="72" fill="#fff3d6" />
      <circle cx="1196" cy="170" r="12" fill="#f1e2bd" />
      <circle cx="1246" cy="214" r="8" fill="#f1e2bd" />
      <line x1="900" y1="90" x2="980" y2="50" stroke="#fff" strokeWidth="3" strokeLinecap="round" style={{ animation: "lofi-shoot 11s ease-in 2s infinite" }} />
      <path d="M0 640 Q300 520 620 610 T1200 580 T1600 600 V900 H0Z" fill="#3a2f6a" />
      <path d="M0 720 Q260 640 560 700 T1100 690 T1600 650 V900 H0Z" fill="#2c2556" />
      {/* little house with a lit window */}
      <g transform="translate(980 600)">
        <rect x="0" y="0" width="120" height="90" fill="#231d47" />
        <path d="M-14 4 L60 -56 L134 4 Z" fill="#1b1638" />
        <rect x="24" y="26" width="30" height="30" rx="4" fill="#ffd98a" style={{ animation: "lofi-glow 6s ease-in-out infinite" }} />
        <rect x="70" y="40" width="28" height="50" rx="4" fill="#1b1638" />
      </g>
      <path d="M0 800 Q400 740 800 790 T1600 770 V900 H0Z" fill="#1f1a42" />
      <Stars n={18} seed={5} maxY={140} color="#d8ff9a" />
    </Svg>
  );
}

function SunsetScene() {
  const r = rng(33);
  return (
    <Svg label="A pastel sunset over rolling hills with clouds drifting by">
      <defs>
        <linearGradient id="ss-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#7d6bc9" />
          <stop offset=".45" stopColor="#f29bb4" />
          <stop offset=".8" stopColor="#ffc08f" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#ss-sky)" />
      <g style={{ animation: "lofi-bob 12s ease-in-out infinite" }}>
        <circle cx="800" cy="560" r="170" fill="#ffe0a8" opacity=".5" />
        <circle cx="800" cy="560" r="120" fill="#fff0c4" />
      </g>
      {Array.from({ length: 5 }, (_, i) => (
        <g key={i} style={{ animation: `lofi-drift ${70 + r() * 50}s linear ${-r() * 100}s infinite` }} fill="#fff" opacity={0.5 + r() * 0.3}>
          <g transform={`translate(0 ${80 + i * 70}) scale(${0.7 + r() * 0.7})`}>
            <ellipse cx="0" cy="0" rx="110" ry="26" />
            <ellipse cx="-30" cy="-20" rx="50" ry="30" />
            <ellipse cx="30" cy="-26" rx="56" ry="36" />
          </g>
        </g>
      ))}
      {[0, 1, 2].map((i) => (
        <g key={i} style={{ animation: `lofi-fly ${36 + i * 7}s linear ${-i * 13}s infinite` }}>
          <g transform={`translate(0 ${300 + i * 40})`} fill="none" stroke="#4b3a6b" strokeWidth="4" strokeLinecap="round">
            <path d="M-16 0 q8 -10 16 0 q8 -10 16 0" style={{ animation: "lofi-flap .6s ease-in-out infinite", transformOrigin: "center" }} />
          </g>
        </g>
      ))}
      <path d="M0 640 Q320 560 640 630 T1240 610 T1600 590 V900 H0Z" fill="#c78fc0" />
      <path d="M0 710 Q300 650 700 700 T1600 670 V900 H0Z" fill="#a173ac" />
      <path d="M0 790 Q500 730 900 780 T1600 760 V900 H0Z" fill="#7f5895" />
      {/* a few trees */}
      {[180, 260, 1360, 1440, 1500].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i < 2 ? 700 : 690})`} fill="#5f4580">
          <rect x="-4" y="0" width="8" height="40" />
          <ellipse cx="0" cy="-10" rx="26" ry="40" />
        </g>
      ))}
    </Svg>
  );
}

function SakuraScene() {
  const r = rng(51);
  return (
    <Svg label="Cherry blossom petals drifting past a soft sky">
      <defs>
        <linearGradient id="sk-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#a9c4f2" />
          <stop offset=".7" stopColor="#f6d3e3" />
          <stop offset="1" stopColor="#ffe8ef" />
        </linearGradient>
      </defs>
      <rect width="1600" height="900" fill="url(#sk-sky)" />
      <circle cx="1240" cy="220" r="80" fill="#fff6ea" opacity=".8" />
      <path d="M0 700 Q400 620 800 680 T1600 650 V900 H0Z" fill="#c9b3e0" />
      <path d="M0 780 Q500 720 1000 770 T1600 750 V900 H0Z" fill="#b39bd4" />
      {/* the tree */}
      <g style={{ animation: "lofi-sway 9s ease-in-out infinite", transformOrigin: "0 900px" }}>
        <path d="M120 900 C140 720 120 560 220 420 C260 360 330 330 420 300" fill="none" stroke="#6e4f6e" strokeWidth="38" strokeLinecap="round" />
        <path d="M200 520 C260 470 320 470 380 480" fill="none" stroke="#6e4f6e" strokeWidth="20" strokeLinecap="round" />
        {Array.from({ length: 22 }, (_, i) => (
          <circle key={i} cx={90 + r() * 460} cy={200 + r() * 320} r={38 + r() * 46} fill={["#f7b6cc", "#f9c6d7", "#f4a9c2"][i % 3]} />
        ))}
      </g>
      {Array.from({ length: 46 }, (_, i) => (
        <g key={i} transform={`translate(${r() * 1600} 0)`}>
          <ellipse
            cx="0"
            cy="0"
            rx={6 + r() * 5}
            ry={4 + r() * 3}
            fill={r() > 0.5 ? "#f7a8c2" : "#ffd0de"}
            style={{ animation: `lofi-petal ${10 + r() * 10}s linear ${-r() * 20}s infinite` }}
          />
        </g>
      ))}
    </Svg>
  );
}

const DRAW: Record<SceneId, () => React.ReactElement> = {
  rain: RainScene,
  room: RoomScene,
  night: NightScene,
  sunset: SunsetScene,
  sakura: SakuraScene,
};

export function LofiScene({ id }: { id: SceneId }) {
  const Draw = DRAW[id];
  return (
    <>
      <style>{CSS}</style>
      <Draw />
    </>
  );
}

/** A small, still preview for the picker. */
export function ScenePreview({ id }: { id: SceneId }) {
  return (
    <div className="lofi-still relative size-full overflow-hidden">
      <style>{".lofi-still .lofi * { animation: none !important; }"}</style>
      <LofiScene id={id} />
    </div>
  );
}

export function useFocusBg() {
  const [bg, setBg] = useState<FocusBg>("rain");
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setBg(loadFocusBg());
  }, []);
  const choose = (v: FocusBg) => {
    setBg(v);
    saveFocusBg(v);
  };
  return [bg, choose] as const;
}
