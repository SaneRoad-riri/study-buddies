"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";

export const PRESETS = [
  { id: "lavender", name: "Lavender", accent: "#7c6bd6" },
  { id: "peach", name: "Peach", accent: "#f08a5d" },
  { id: "mint", name: "Mint", accent: "#3fb68b" },
  { id: "sky", name: "Sky", accent: "#4a9be8" },
  { id: "strawberry", name: "Strawberry", accent: "#e8608a" },
  { id: "honey", name: "Honey", accent: "#e0a420" },
] as const;

export type Mode = "light" | "dark";

const INK = "#26232e";
/** Linear luminance of a #rrggbb color (WCAG formula). */
function lum(hex: string) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return 0;
  const n = parseInt(m[1], 16);
  return [16, 8, 0]
    .map((s) => ((n >> s) & 255) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
    .reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0);
}
/** Text color that reads best on a filled background: white on darker colors, dark ink on light ones. */
export function readableOn(hex: string) {
  const L = lum(hex);
  const white = 1.05 / (L + 0.05);
  const ink = (L + 0.05) / (lum(INK) + 0.05);
  return white >= ink ? "#ffffff" : INK;
}
type ThemeState = { accent: string; mode: Mode };

const KEY = "sb-theme";
const DEFAULT: ThemeState = { accent: PRESETS[0].accent, mode: "light" };

// Runs before React hydrates so the page never flashes the wrong colors.
export const themeBootScript = `(function(){try{var t=JSON.parse(localStorage.getItem("${KEY}")||"{}");var d=document.documentElement;if(t.accent){d.style.setProperty("--accent",t.accent);if(t.onAccent)d.style.setProperty("--on-accent",t.onAccent);}d.dataset.mode=t.mode||"light";}catch(e){}})();`;

const Ctx = createContext<{
  accent: string;
  mode: Mode;
  setAccent: (hex: string) => void;
  setMode: (m: Mode) => void;
}>({ ...DEFAULT, setAccent: () => {}, setMode: () => {} });

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<ThemeState>(DEFAULT);

  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setState({ ...DEFAULT, accent: saved.accent ?? DEFAULT.accent, mode: saved.mode ?? DEFAULT.mode });
      // Older saves have no text color yet: work it out now.
      if (saved.accent) document.documentElement.style.setProperty("--on-accent", readableOn(saved.accent));
    } catch {}
  }, []);

  const apply = useCallback((next: ThemeState) => {
    setState(next);
    const onAccent = readableOn(next.accent);
    localStorage.setItem(KEY, JSON.stringify({ ...next, onAccent }));
    const d = document.documentElement;
    d.style.setProperty("--accent", next.accent);
    d.style.setProperty("--on-accent", onAccent);
    d.dataset.mode = next.mode;
  }, []);

  return (
    <Ctx.Provider
      value={{
        ...state,
        setAccent: (accent) => apply({ ...state, accent }),
        setMode: (mode) => apply({ ...state, mode }),
      }}
    >
      {children}
    </Ctx.Provider>
  );
}

export const useTheme = () => useContext(Ctx);
