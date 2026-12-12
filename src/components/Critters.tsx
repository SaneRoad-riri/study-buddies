// Original animal avatars drawn in the same style as Mochi the bunny.
const INK = "#2b2733";

type Critter = { id: string; name: string; face: string; ear: string; inner?: string; draw: "bunny" | "cat" | "bear" | "panda" | "fox" | "frog" | "penguin" | "chick" | "koala" | "hamster" | "owl" | "mouse" };

export const CRITTERS: Critter[] = [
  { id: "bunny", name: "Bunny", face: "#fffaf5", ear: "#fffaf5", inner: "#f7c3cf", draw: "bunny" },
  { id: "cat", name: "Cat", face: "#ffd9a8", ear: "#ffd9a8", inner: "#f7b6a8", draw: "cat" },
  { id: "bear", name: "Bear", face: "#c99a72", ear: "#c99a72", inner: "#e9c6a5", draw: "bear" },
  { id: "panda", name: "Panda", face: "#ffffff", ear: "#2f2b36", draw: "panda" },
  { id: "fox", name: "Fox", face: "#f39a5b", ear: "#f39a5b", inner: "#fff3e6", draw: "fox" },
  { id: "frog", name: "Frog", face: "#9edc8f", ear: "#9edc8f", draw: "frog" },
  { id: "penguin", name: "Penguin", face: "#3a3646", ear: "#3a3646", draw: "penguin" },
  { id: "chick", name: "Chick", face: "#ffe27a", ear: "#ffe27a", draw: "chick" },
  { id: "koala", name: "Koala", face: "#bfc3cc", ear: "#bfc3cc", inner: "#f2e6ee", draw: "koala" },
  { id: "hamster", name: "Hamster", face: "#f4c89a", ear: "#f4c89a", inner: "#f7b6c2", draw: "hamster" },
  { id: "owl", name: "Owl", face: "#b48ad6", ear: "#b48ad6", draw: "owl" },
  { id: "mouse", name: "Mouse", face: "#d9d4e4", ear: "#d9d4e4", inner: "#f7c3cf", draw: "mouse" },
];

export const isCritter = (id: string | null | undefined) => !!id && CRITTERS.some((c) => c.id === id);

function Eyes({ y = 36, gap = 8, light = false }: { y?: number; gap?: number; light?: boolean }) {
  const fill = light ? "#fff" : INK;
  return (
    <>
      <circle cx={32 - gap} cy={y} r="3" fill={fill} />
      <circle cx={32 + gap} cy={y} r="3" fill={fill} />
      {!light && <circle cx={33 - gap} cy={y - 1} r="1" fill="#fff" />}
      {!light && <circle cx={33 + gap} cy={y - 1} r="1" fill="#fff" />}
    </>
  );
}
const Smile = ({ y = 43, color = INK }: { y?: number; color?: string }) => <path d={`M29 ${y}q3 3 6 0`} stroke={color} strokeWidth="2.2" fill="none" strokeLinecap="round" />;
const Cheeks = ({ y = 42 }: { y?: number }) => (
  <>
    <ellipse cx="17.5" cy={y} rx="4" ry="2.5" fill="#f7a8b8" opacity=".75" />
    <ellipse cx="46.5" cy={y} rx="4" ry="2.5" fill="#f7a8b8" opacity=".75" />
  </>
);

export function CritterFace({ id, size = 40, bg, sleeping = false }: { id: string; size?: number; bg?: string; sleeping?: boolean }) {
  const c = CRITTERS.find((x) => x.id === id) ?? CRITTERS[0];
  const st = { stroke: INK, strokeWidth: 2.2 };
  let ears = null;
  let extra = null;
  const face = <circle cx="32" cy="37" r="19" fill={c.face} {...st} />;
  switch (c.draw) {
    case "bunny":
      ears = (
        <>
          <ellipse cx="24" cy="15" rx="5" ry="12" fill={c.ear} {...st} transform="rotate(-10 24 15)" />
          <ellipse cx="40" cy="15" rx="5" ry="12" fill={c.ear} {...st} transform="rotate(10 40 15)" />
          <ellipse cx="24" cy="16" rx="2" ry="7" fill={c.inner} transform="rotate(-10 24 16)" />
          <ellipse cx="40" cy="16" rx="2" ry="7" fill={c.inner} transform="rotate(10 40 16)" />
        </>
      );
      break;
    case "cat":
    case "fox":
      ears = (
        <>
          <path d="M14 30 16 11l13 9z" fill={c.ear} {...st} strokeLinejoin="round" />
          <path d="M50 30 48 11l-13 9z" fill={c.ear} {...st} strokeLinejoin="round" />
          <path d="m18 24 1-8 6 5z" fill={c.inner} />
          <path d="m46 24-1-8-6 5z" fill={c.inner} />
        </>
      );
      if (c.draw === "fox") extra = <path d="M14 40c6 0 10 2 13 7 2 4 8 4 10 0 3-5 7-7 13-7-1 9-8 15-18 15s-17-6-18-15z" fill={c.inner} />;
      if (c.draw === "cat") extra = <path d="M28 21l1 5M32 20v5M36 21l-1 5" stroke="#d98f5f" strokeWidth="2" strokeLinecap="round" />;
      break;
    case "bear":
    case "hamster":
    case "koala":
    case "mouse": {
      const r = c.draw === "koala" ? 9 : c.draw === "mouse" ? 9.5 : c.draw === "hamster" ? 5.5 : 7;
      const ex = c.draw === "koala" || c.draw === "mouse" ? 13 : 16;
      const ey = c.draw === "hamster" ? 22 : 21;
      ears = (
        <>
          <circle cx={ex} cy={ey} r={r} fill={c.ear} {...st} />
          <circle cx={64 - ex} cy={ey} r={r} fill={c.ear} {...st} />
          <circle cx={ex} cy={ey} r={r * 0.5} fill={c.inner} />
          <circle cx={64 - ex} cy={ey} r={r * 0.5} fill={c.inner} />
        </>
      );
      if (c.draw === "bear") extra = <ellipse cx="32" cy="45" rx="8" ry="6" fill={c.inner} />;
      if (c.draw === "koala") extra = <ellipse cx="32" cy="41" rx="4" ry="5.5" fill="#4a4556" />;
      if (c.draw === "hamster") extra = <path d="M14 42c4 9 10 13 18 13s14-4 18-13c-5 3-11 4-18 4s-13-1-18-4z" fill="#fff6ec" />;
      if (c.draw === "mouse") extra = <path d="M22 44l-9-1M22 46l-8 3M42 44l9-1M42 46l8 3" stroke={INK} strokeWidth="1.4" strokeLinecap="round" opacity=".5" />;
      break;
    }
    case "panda":
      ears = (
        <>
          <circle cx="16" cy="22" r="7" fill={c.ear} {...st} />
          <circle cx="48" cy="22" r="7" fill={c.ear} {...st} />
        </>
      );
      extra = (
        <>
          <ellipse cx="23" cy="36" rx="5.5" ry="6.5" fill="#2f2b36" transform="rotate(-20 23 36)" />
          <ellipse cx="41" cy="36" rx="5.5" ry="6.5" fill="#2f2b36" transform="rotate(20 41 36)" />
        </>
      );
      break;
    case "frog":
      ears = (
        <>
          <circle cx="21" cy="22" r="8" fill={c.ear} {...st} />
          <circle cx="43" cy="22" r="8" fill={c.ear} {...st} />
        </>
      );
      break;
    case "penguin":
      extra = <path d="M32 26c-7-3-14 2-14 10 0 9 6 16 14 16s14-7 14-16c0-8-7-13-14-10z" fill="#fffdf8" />;
      break;
    case "chick":
      ears = <path d="M30 18c-1-4 1-7 3-7-1 3 2 4 1 7M34 18c1-3 4-4 5-3-2 1-2 3-3 4" fill={c.face} {...st} strokeLinejoin="round" />;
      break;
    case "owl":
      ears = (
        <>
          <path d="M15 28 14 14l11 8z" fill={c.ear} {...st} strokeLinejoin="round" />
          <path d="M49 28l1-14-11 8z" fill={c.ear} {...st} strokeLinejoin="round" />
        </>
      );
      extra = (
        <>
          <circle cx="24" cy="35" r="7.5" fill="#fffdf8" />
          <circle cx="40" cy="35" r="7.5" fill="#fffdf8" />
        </>
      );
      break;
  }

  const beak = c.draw === "penguin" || c.draw === "chick" || c.draw === "owl";
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true" className="shrink-0">
      {bg && <circle cx="32" cy="32" r="32" fill={bg} />}
      <g transform="translate(0 -1)">
        {ears}
        {face}
        {extra}
        {c.draw === "frog" ? (
          <>
            {sleeping ? (
              <path d="M18 22q3 3 6 0M40 22q3 3 6 0" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
            ) : (
              <>
                <circle cx="21" cy="22" r="3.2" fill={INK} />
                <circle cx="43" cy="22" r="3.2" fill={INK} />
              </>
            )}
            <path d="M24 42q8 6 16 0" stroke={INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
            <Cheeks y={40} />
          </>
        ) : (
          <>
            {sleeping ? (
              <path d={`M21 36q3 3 6 0M37 36q3 3 6 0`} stroke={c.draw === "panda" ? "#fff" : INK} strokeWidth="2.2" fill="none" strokeLinecap="round" />
            ) : (
              <Eyes y={c.draw === "owl" ? 35 : 36} gap={8} light={c.draw === "panda"} />
            )}
            {c.draw === "panda" && !sleeping && (
              <>
                <circle cx="24" cy="36" r="2.2" fill="#fff" />
                <circle cx="40" cy="36" r="2.2" fill="#fff" />
              </>
            )}
            {beak ? <path d="M29 42h6l-3 4z" fill="#f6a43b" stroke={INK} strokeWidth="1.5" strokeLinejoin="round" /> : c.draw === "koala" ? <Smile y={48} /> : <Smile y={c.draw === "bear" ? 45 : 43} />}
            {c.draw !== "penguin" && <Cheeks y={c.draw === "bear" ? 42 : 43} />}
            {c.draw === "penguin" && <Cheeks y={45} />}
            {(c.draw === "bear" || c.draw === "cat" || c.draw === "fox" || c.draw === "mouse" || c.draw === "hamster") && <ellipse cx="32" cy={c.draw === "bear" ? 42 : 40.5} rx="2" ry="1.4" fill={INK} />}
          </>
        )}
      </g>
    </svg>
  );
}
