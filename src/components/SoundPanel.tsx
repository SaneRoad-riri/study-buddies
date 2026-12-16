"use client";

import { useEffect, useState } from "react";
import { Icon } from "@/components/Icon";
import {
  ALARMS,
  AMBIENCES,
  type AlarmId,
  type AmbienceId,
  TRACKS,
  currentAmbience,
  loadPrefs,
  musicState,
  onMusicChange,
  playAlarm,
  playAmbience,
  playTrack,
  savePrefs,
  setAmbienceVolume,
  setMusicVolume,
  stopAmbience,
  toggleMusic,
  type SoundPrefs,
} from "@/lib/sound";

function Slider({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <label className="flex items-center gap-2 text-xs font-bold text-muted">
      <Icon name="volLow" size={16} />
      <input type="range" min={0} max={1} step={0.05} value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label={label} className="w-full accent-[var(--accent)]" />
      <Icon name="volHigh" size={16} />
    </label>
  );
}

export function SoundPanel() {
  const [p, setP] = useState<SoundPrefs | null>(null);
  const [playing, setPlaying] = useState<AmbienceId>("off");
  const [music, setMusic] = useState({ index: -1, playing: false });

  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect */
    setP(loadPrefs());
    setPlaying(currentAmbience());
    setMusic(musicState());
    /* eslint-enable react-hooks/set-state-in-effect */
    return onMusicChange(() => setMusic(musicState()));
  }, []);

  if (!p) return null;
  const set = (patch: Partial<SoundPrefs>) => {
    const next = { ...p, ...patch };
    setP(next);
    savePrefs(next);
  };

  return (
    <div className="card space-y-5 p-5">
      <p className="font-display text-lg font-bold"><span className="inline-flex items-center gap-2"><Icon name="headphones" className="text-accent-ink" /> Sounds</span></p>

      <div>
        <p className="text-xs font-bold tracking-widest text-muted">WHEN TIME&apos;S UP</p>
        <div className="mt-2 flex gap-2">
          <select
            value={p.alarm}
            onChange={(e) => {
              set({ alarm: e.target.value as AlarmId });
              playAlarm(e.target.value as AlarmId, p.alarmVol);
            }}
            className="input py-2"
            aria-label="Alarm sound"
          >
            {ALARMS.map((a) => (
              <option key={a.id} value={a.id}>{a.label}</option>
            ))}
          </select>
          <button onClick={() => playAlarm(p.alarm, p.alarmVol)} className="btn btn-ghost px-3 py-2 text-sm" title="Test sound" aria-label="Test sound"><Icon name="play" size={16} /></button>
        </div>
        <div className="mt-2"><Slider label="Alarm volume" value={p.alarmVol} onChange={(v) => set({ alarmVol: v })} /></div>
      </div>

      <div>
        <p className="text-xs font-bold tracking-widest text-muted">BACKGROUND</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {AMBIENCES.map((a) => (
            <button
              key={a.id}
              onClick={() => {
                if (a.id === "off") stopAmbience();
                else playAmbience(a.id, p.ambVol);
                setPlaying(a.id);
                set({ ambience: a.id });
              }}
              className={`inline-flex items-center gap-1 rounded-full border-[1.5px] px-2.5 py-1 text-xs font-bold ${playing === a.id ? "border-accent bg-softer text-accent-ink" : "border-line text-muted"}`}
            >
              <Icon name={a.icon} size={14} /> {a.label}
            </button>
          ))}
        </div>
        {playing !== "off" && (
          <div className="mt-2">
            <Slider label="Background volume" value={p.ambVol} onChange={(v) => { set({ ambVol: v }); setAmbienceVolume(v); }} />
          </div>
        )}
      </div>

      <div>
        <p className="text-xs font-bold tracking-widest text-muted">MUSIC</p>
        {TRACKS.length === 0 ? (
          <p className="mt-2 rounded-2xl bg-softer p-3 text-xs text-muted">No room music here yet. A room admin adds songs in Room theme, and you can turn room music off for this device in Profile.</p>
        ) : (
          <>
            <div className="mt-2 flex items-center gap-2">
              <button onClick={() => playTrack(music.index - 1, p.musicVol)} className="grid size-9 place-items-center rounded-full hover:bg-softer" aria-label="Previous"><Icon name="prev" size={18} /></button>
              <button onClick={() => toggleMusic(p.musicVol)} className="grid size-11 place-items-center rounded-full bg-accent text-on-accent" aria-label={music.playing ? "Pause music" : "Play music"}>
                <Icon name={music.playing ? "pause" : "play"} size={18} />
              </button>
              <button onClick={() => playTrack(music.index + 1, p.musicVol)} className="grid size-9 place-items-center rounded-full hover:bg-softer" aria-label="Next"><Icon name="skip" size={18} /></button>
              <div className="min-w-0 flex-1 text-sm">
                <p className="truncate font-bold">{TRACKS[Math.max(0, music.index)].title}</p>
                <p className="truncate text-xs text-muted">{TRACKS[Math.max(0, music.index)].artist}</p>
              </div>
            </div>
            <div className="mt-2"><Slider label="Music volume" value={p.musicVol} onChange={(v) => { set({ musicVol: v }); setMusicVolume(v); }} /></div>
            {TRACKS[Math.max(0, music.index)].credit && <p className="mt-1 text-[10px] text-muted">{TRACKS[Math.max(0, music.index)].credit}</p>}
          </>
        )}
      </div>
    </div>
  );
}
