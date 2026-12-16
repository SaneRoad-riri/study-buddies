// Hand-made icon set: rounded 2px strokes with a soft tinted fill, so it matches the theme color.
import type { SVGProps } from "react";

const S = { fill: "var(--soft)" } as const; // tinted fill for "duotone" shapes

const PATHS = {
  home: (
    <>
      <path d="M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z" style={S} />
      <path d="M10 20.5v-5a2 2 0 0 1 4 0v5" />
    </>
  ),
  timer: (
    <>
      <circle cx="12" cy="13.5" r="7" style={S} />
      <path d="M12 10v3.5l2.5 1.5M10 3.5h4M12 3.5v3M18.5 7l1.2-1.2" />
    </>
  ),
  room: (
    <>
      <circle cx="9" cy="9" r="3.2" style={S} />
      <circle cx="16.5" cy="10" r="2.6" style={S} />
      <path d="M3.5 19.5c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8M14.5 15.2c.6-.3 1.3-.5 2-.5 2.2 0 3.8 1.5 4.3 4" />
    </>
  ),
  trophy: (
    <>
      <path d="M7.5 4h9v5a4.5 4.5 0 0 1-9 0z" style={S} />
      <path d="M7.5 6H5a2.5 2.5 0 0 0 2.6 3.4M16.5 6H19a2.5 2.5 0 0 1-2.6 3.4M12 13.5V17M8.5 20h7M9.5 17h5v3h-5z" />
    </>
  ),
  chart: (
    <>
      <rect x="4" y="12" width="4" height="8" rx="1.2" style={S} />
      <rect x="10" y="7" width="4" height="13" rx="1.2" style={S} />
      <rect x="16" y="4" width="4" height="16" rx="1.2" style={S} />
    </>
  ),
  user: (
    <>
      <circle cx="12" cy="9" r="4" style={S} />
      <path d="M5 20c.9-3.6 3.7-5.5 7-5.5s6.1 1.9 7 5.5" />
    </>
  ),
  notes: (
    <>
      <path d="M6 3.5h9l3.5 3.5v13.5H6z" style={S} />
      <path d="M14.5 3.5V7.5h4M9 12h6M9 15.5h4" />
    </>
  ),
  cards: (
    <>
      <rect x="3.5" y="7" width="12" height="13" rx="2" transform="rotate(-8 9.5 13.5)" />
      <rect x="8.5" y="4.5" width="12" height="13" rx="2" style={S} />
      <path d="M12 11h5" />
    </>
  ),
  quiz: (
    <>
      <circle cx="12" cy="12" r="8.5" style={S} />
      <path d="M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.5v.6" />
      <circle cx="12" cy="16.8" r=".6" fill="currentColor" />
    </>
  ),
  calendar: (
    <>
      <rect x="4" y="5.5" width="16" height="15" rx="2.5" style={S} />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4M8 14h2M14 14h2M8 17h2" />
    </>
  ),
  chat: (
    <>
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H11l-4.5 4v-4h0A2.5 2.5 0 0 1 4 13.5z" style={S} />
      <path d="M8.5 9.5h7M8.5 12.5h4" />
    </>
  ),
  logout: (
    <>
      <path d="M13.5 4.5h-7a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h7" />
      <path d="M10 12h10M16.5 8.5 20 12l-3.5 3.5" />
    </>
  ),
  play: <path d="M8 5.5v13l10.5-6.5z" fill="currentColor" />,
  pause: (
    <>
      <rect x="6.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
      <rect x="13.5" y="5" width="4" height="14" rx="1.2" fill="currentColor" />
    </>
  ),
  stop: <rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor" />,
  skip: (
    <>
      <path d="M5.5 6v12l8.5-6z" fill="currentColor" />
      <path d="M17.5 6v12" strokeWidth="2.6" />
    </>
  ),
  prev: (
    <>
      <path d="M18.5 6v12L10 12z" fill="currentColor" />
      <path d="M6.5 6v12" strokeWidth="2.6" />
    </>
  ),
  reset: (
    <>
      <path d="M5 12a7 7 0 1 0 2.1-5" />
      <path d="M4.5 4.5v4h4" />
    </>
  ),
  flame: <path d="M12 21c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.7-5.3 3.8-8.8 2.4 1.4 3.2 3.4 3 5.2 1-.6 1.8-1.7 2-3 2 1.6 4.2 4.1 4.2 6.9C18.5 18.4 15.9 21 12 21z" style={S} />,
  star: <path d="m12 3.8 2.5 5.1 5.6.8-4 4 .9 5.6-5-2.7-5 2.7.9-5.6-4-4 5.6-.8z" style={S} />,
  books: (
    <>
      <rect x="4" y="4.5" width="4.5" height="15.5" rx="1.2" style={S} />
      <rect x="9.5" y="6.5" width="4.5" height="13.5" rx="1.2" />
      <path d="m15.3 7.6 3.5-.9 2.4 12.6-3.5.9z" style={S} />
    </>
  ),
  sparkle: <path d="M12 3.5c.6 4.4 2.1 5.9 6.5 6.5-4.4.6-5.9 2.1-6.5 6.5-.6-4.4-2.1-5.9-6.5-6.5 4.4-.6 5.9-2.1 6.5-6.5zM18.5 15.5c.3 1.8.9 2.4 2.5 2.6-1.6.3-2.2.9-2.5 2.6-.3-1.7-.9-2.3-2.5-2.6 1.6-.2 2.2-.8 2.5-2.6z" style={S} />,
  mail: (
    <>
      <rect x="3.5" y="5.5" width="17" height="13" rx="2.5" style={S} />
      <path d="m4.5 7 7.5 6 7.5-6" />
    </>
  ),
  palette: (
    <>
      <path d="M12 3.5a8.5 8.5 0 0 0 0 17c1.4 0 2-.9 1.6-2-.5-1.3.4-2.5 1.8-2.5H17a3.5 3.5 0 0 0 3.5-3.5c0-5-3.8-9-8.5-9z" style={S} />
      <circle cx="8" cy="11" r="1.2" fill="currentColor" />
      <circle cx="11" cy="7.5" r="1.2" fill="currentColor" />
      <circle cx="15.5" cy="8.5" r="1.2" fill="currentColor" />
    </>
  ),
  headphones: (
    <>
      <path d="M4.5 15v-2.5a7.5 7.5 0 0 1 15 0V15" />
      <rect x="3.5" y="13.5" width="4.5" height="6.5" rx="1.8" style={S} />
      <rect x="16" y="13.5" width="4.5" height="6.5" rx="1.8" style={S} />
    </>
  ),
  rain: (
    <>
      <path d="M7 14.5a4 4 0 0 1-.3-8A5.5 5.5 0 0 1 17.2 8a3.3 3.3 0 0 1 .3 6.5z" style={S} />
      <path d="m8.5 17.5-1 2M12.5 17.5l-1 2M16.5 17.5l-1 2" />
    </>
  ),
  noise: <path d="M3.5 12h2l1.5-5 2 10 2-12 2 14 2-11 2 8 1.5-4h2" />,
  hum: <path d="M3.5 12c2-4.5 3.5-4.5 5.5 0s3.5 4.5 5.5 0 3.5-4.5 5.5 0" />,
  wave: (
    <>
      <path d="M3.5 15c1.6 0 2.4-1.5 4.2-1.5S10.3 15 12 15s2.5-1.5 4.3-1.5S18.9 15 20.5 15" />
      <path d="M3.5 19c1.6 0 2.4-1.5 4.2-1.5S10.3 19 12 19s2.5-1.5 4.3-1.5S18.9 19 20.5 19M6 11c0-3.5 2.6-6.5 6.5-6.5 2.4 0 4 1.3 4 3s-1.4 2.5-3 2.5" />
    </>
  ),
  mute: (
    <>
      <path d="M4.5 9.5h3l4.5-4v13l-4.5-4h-3z" style={S} />
      <path d="m16 10 4 4M20 10l-4 4" />
    </>
  ),
  volLow: <path d="M5.5 9.5h3l4-3.5v12l-4-3.5h-3zM16 10a3 3 0 0 1 0 4" />,
  volHigh: <path d="M4 9.5h3l4-3.5v12l-4-3.5H4zM14.5 9.5a3.5 3.5 0 0 1 0 5M17 7a7 7 0 0 1 0 10" />,
  crown: <path d="M4.5 17.5 3.5 8l4.5 3.5L12 5l4 6.5L20.5 8l-1 9.5z" style={S} />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  arrowRight: <path d="M5 12h14M13.5 6.5 19 12l-5.5 5.5" />,
  coffee: (
    <>
      <path d="M4.5 9.5h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z" style={S} />
      <path d="M15.5 11h1.5a2.5 2.5 0 0 1 0 5h-1.8M8 3.5c-.7 1 .7 2 0 3M11.5 3.5c-.7 1 .7 2 0 3" />
    </>
  ),
  book: (
    <>
      <path d="M12 6.5C10 5 7.5 4.5 4 4.8v13.5c3.5-.3 6 .2 8 1.7 2-1.5 4.5-2 8-1.7V4.8c-3.5-.3-6 .2-8 1.7z" style={S} />
      <path d="M12 6.5V20" />
    </>
  ),
  megaphone: (
    <>
      <path d="M4 10v4h3l9 4.5v-13L7 10z" style={S} />
      <path d="M7.5 14.5 9 19.5h2.5M19 10v4" />
    </>
  ),
  image: (
    <>
      <rect x="3.5" y="5" width="17" height="14" rx="3" style={S} />
      <circle cx="9" cy="10" r="1.6" />
      <path d="m4 17.5 4.5-4.2 3 2.7 3.5-3.6 5 4.6" />
    </>
  ),
  quote: (
    <>
      <path d="M5 11.5c0-3 1.6-5 4-5.5M5 11.5h3.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-2A1.5 1.5 0 0 1 5 16z" style={S} />
      <path d="M14 11.5c0-3 1.6-5 4-5.5M14 11.5h3.5a1.5 1.5 0 0 1 1.5 1.5v3a1.5 1.5 0 0 1-1.5 1.5h-2a1.5 1.5 0 0 1-1.5-1.5z" style={S} />
    </>
  ),
  upload: (
    <>
      <path d="M4.5 15v2.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2V15" />
      <path d="M12 15V4.5M7.5 9 12 4.5 16.5 9" />
    </>
  ),
  music: (
    <>
      <path d="M9 17.5V6l10-2v11.5" />
      <circle cx="6.5" cy="17.5" r="2.5" style={S} />
      <circle cx="16.5" cy="15.5" r="2.5" style={S} />
    </>
  ),
  copy: (
    <>
      <rect x="8.5" y="8.5" width="11.5" height="11.5" rx="2.2" style={S} />
      <path d="M15.5 8.5V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v7.5a2 2 0 0 0 2 2h2.5" />
    </>
  ),
  link: <path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" />,
  live: (
    <>
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4" />
    </>
  ),
  plus: <path d="M12 5v14M5 12h14" />,
  more: (
    <>
      <rect x="4" y="4" width="6.5" height="6.5" rx="2" style={S} />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="2" style={S} />
    </>
  ),
  send: <path d="M4.5 11.5 19.5 4.5l-5 15-3-6.5z" style={S} />,
  trash: (
    <>
      <path d="M6.5 7.5h11l-1 12h-9z" style={S} />
      <path d="M4.5 7.5h15M9.5 7.5V5h5v2.5M10.5 11v5M13.5 11v5" />
    </>
  ),
  pin: <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11zM12 12.3a2.3 2.3 0 1 0 0-4.6 2.3 2.3 0 0 0 0 4.6z" style={S} />,
  chevLeft: <path d="M14.5 6 8.5 12l6 6" />,
  chevRight: <path d="m9.5 6 6 6-6 6" />,
  expand: <path d="M4.5 9V4.5H9M15 4.5h4.5V9M19.5 15v4.5H15M9 19.5H4.5V15" />,
  shrink: <path d="M9 4.5V9H4.5M19.5 9H15V4.5M15 19.5V15h4.5M4.5 15H9v4.5" />,
  sidebar: (
    <>
      <rect x="3.5" y="4.5" width="17" height="15" rx="3" />
      <path d="M9.5 4.5v15" />
      <path d="M5.5 8h2M5.5 11h2" />
    </>
  ),
  reply: <path d="M10 6.5 4.5 12l5.5 5.5M4.5 12h9a6 6 0 0 1 6 6v.5" />,
  edit: (
    <>
      <path d="M15.5 5.5 18.5 8.5 9 18l-4 1 1-4z" style={S} />
      <path d="M13.5 7.5l3 3" />
    </>
  ),
  share: (
    <>
      <path d="M6.5 4.5h11a2 2 0 0 1 2 2V14a2 2 0 0 1-2 2h-6L7 19.5V16h-.5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2z" style={S} />
      <path d="M8.8 12.8c.5-2.3 2.2-3.6 5-3.6M12.2 7l2 2.2-2 2.2" />
    </>
  ),
  smile: (
    <>
      <circle cx="12" cy="12" r="8.5" style={S} />
      <path d="M8.5 14q3.5 3.5 7 0" />
      <path d="M9 9.5v1M15 9.5v1" />
    </>
  ),
  sticker: (
    <>
      <path d="M5.5 4.5h13a1 1 0 0 1 1 1v8l-6 6h-8a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1z" style={S} />
      <path d="M19.5 13.5h-5a1 1 0 0 0-1 1v5" />
      <path d="M9 9.5v.5M14.5 9.5v.5M9 13q1.5 1.5 3 1" />
    </>
  ),
  eye: (
    <>
      <path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" style={S} />
      <circle cx="12" cy="12" r="2.8" />
    </>
  ),
  clock: (
    <>
      <circle cx="12" cy="13" r="7.5" style={S} />
      <path d="M12 9.5V13l2.5 1.8M10 3h4M18.5 6l1.2-1.2" />
    </>
  ),
  shuffle: (
    <>
      <path d="M4 7h3.5c4.5 0 4.5 10 9 10H20M4 17h3.5c1.6 0 2.6-1.3 3.4-3M13.1 10c.8-1.7 1.8-3 3.4-3H20" />
      <path d="M17.5 4.5 20 7l-2.5 2.5M17.5 14.5 20 17l-2.5 2.5" />
    </>
  ),
  target: (
    <>
      <circle cx="12" cy="12" r="8.5" style={S} />
      <circle cx="12" cy="12" r="4.5" />
      <circle cx="12" cy="12" r=".8" fill="currentColor" />
    </>
  ),
  keyboard: (
    <>
      <rect x="2.5" y="6" width="19" height="12" rx="2.5" style={S} />
      <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M8 14h8" />
    </>
  ),
} as const;

export type IconName = keyof typeof PATHS;
export const isIconName = (n: string): n is IconName => Object.prototype.hasOwnProperty.call(PATHS, n);

export function Icon({ name, size = 20, className, ...rest }: { name: IconName; size?: number } & SVGProps<SVGSVGElement>) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className ?? ""}`}
      {...rest}
    >
      {PATHS[name]}
    </svg>
  );
}

/** Rank badge used on the leaderboard instead of medal emojis. */
export function RankBadge({ rank, size = 28 }: { rank: number; size?: number }) {
  const colors = ["#f5c044", "#b9c2cf", "#e09a6a"];
  const c = colors[rank - 1];
  if (!c) return <span className="font-display font-bold text-muted" style={{ fontSize: size * 0.6 }}>{rank}</span>;
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" aria-label={`Rank ${rank}`}>
      <path d="M9 2h4l-2 8H7zM15 2h4l2 8h-4z" fill={c} opacity=".55" />
      <circle cx="14" cy="17" r="9" fill={c} stroke="rgba(0,0,0,.18)" strokeWidth="1.5" />
      <text x="14" y="21.2" textAnchor="middle" fontSize="11.5" fontWeight="800" fill="#fff" fontFamily="var(--font-display)">{rank}</text>
    </svg>
  );
}
