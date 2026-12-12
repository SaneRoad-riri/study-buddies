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
type ThemeState = { accent: string; mode: Mode };

const KEY = "sb-theme";
const DEFAULT: ThemeState = { accent: PRESETS[0].accent, mode: "light" };

// Runs before React hydrates so the page never flashes the wrong colors.
export const themeBootScript = `(function(){try{var t=JSON.parse(localStorage.getItem("${KEY}")||"{}");var d=document.documentElement;if(t.accent)d.style.setProperty("--accent",t.accent);d.dataset.mode=t.mode||"light";}catch(e){}})();`;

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
      setState({ ...DEFAULT, ...saved });
    } catch {}
  }, []);

  const apply = useCallback((next: ThemeState) => {
    setState(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    const d = document.documentElement;
    d.style.setProperty("--accent", next.accent);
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
