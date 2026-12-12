"use client";

import { PRESETS, useTheme } from "@/lib/theme";

export function ModeToggle() {
  const { mode, setMode } = useTheme();
  return (
    <button
      onClick={() => setMode(mode === "dark" ? "light" : "dark")}
      className="grid size-10 place-items-center rounded-full text-accent-ink hover:bg-softer"
      aria-label={mode === "dark" ? "Switch to light mode" : "Switch to dark mode"}
      title={mode === "dark" ? "Light mode" : "Dark mode"}
    >
      {mode === "dark" ? (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></svg>
      ) : (
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" /></svg>
      )}
    </button>
  );
}

export function ThemePicker() {
  const { accent, setAccent } = useTheme();
  const isPreset = PRESETS.some((p) => p.accent === accent);
  return (
    <div className="flex flex-wrap items-center gap-2.5">
      {PRESETS.map((p) => (
        <button
          key={p.id}
          onClick={() => setAccent(p.accent)}
          title={p.name}
          aria-label={`${p.name} theme`}
          className="size-9 rounded-full border-[3px] transition hover:scale-110"
          style={{
            background: p.accent,
            borderColor: accent === p.accent ? "var(--text)" : "transparent",
            boxShadow: "inset 0 0 0 2px rgba(255,255,255,.7)",
          }}
        />
      ))}
      <label
        title="Pick any color"
        className="relative grid size-9 cursor-pointer place-items-center rounded-full border-[3px] transition hover:scale-110"
        style={{
          background: isPreset
            ? "conic-gradient(#f87171,#fbbf24,#34d399,#60a5fa,#a78bfa,#f472b6,#f87171)"
            : accent,
          borderColor: isPreset ? "transparent" : "var(--text)",
        }}
      >
        <span className="sr-only">Custom color</span>
        <span className="text-sm font-bold text-white drop-shadow">+</span>
        <input
          type="color"
          value={accent}
          onChange={(e) => setAccent(e.target.value)}
          className="absolute inset-0 cursor-pointer opacity-0"
        />
      </label>
    </div>
  );
}
