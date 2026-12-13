"use client";

// All sounds here are generated in the browser, so there are no audio files and no copyright.

export const ALARMS = [
  { id: "chime", label: "Chime" },
  { id: "bell", label: "Bell" },
  { id: "marimba", label: "Marimba" },
  { id: "birds", label: "Birds" },
  { id: "beep", label: "Beep beep" },
  { id: "none", label: "Silent" },
] as const;
export type AlarmId = (typeof ALARMS)[number]["id"];

export const AMBIENCES = [
  { id: "off", label: "Off", icon: "mute" },
  { id: "rain", label: "Rain", icon: "rain" },
  { id: "white", label: "White noise", icon: "noise" },
  { id: "brown", label: "Deep hum", icon: "hum" },
  { id: "ocean", label: "Ocean", icon: "wave" },
] as const;
export type AmbienceId = (typeof AMBIENCES)[number]["id"];

export type SoundPrefs = { alarm: AlarmId; alarmVol: number; ambience: AmbienceId; ambVol: number; musicVol: number };
const KEY = "sb-sound";
const DEFAULTS: SoundPrefs = { alarm: "chime", alarmVol: 0.7, ambience: "off", ambVol: 0.4, musicVol: 0.5 };

export function loadPrefs(): SoundPrefs {
  try {
    return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") };
  } catch {
    return DEFAULTS;
  }
}
export function savePrefs(p: SoundPrefs) {
  localStorage.setItem(KEY, JSON.stringify(p));
}

let ctx: AudioContext | null = null;
function ac() {
  if (!ctx) ctx = new AudioContext();
  if (ctx.state === "suspended") ctx.resume();
  return ctx;
}

function tone(c: AudioContext, out: AudioNode, freq: number, at: number, dur: number, type: OscillatorType, peak: number) {
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = type;
  o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + 0.015);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.05);
}

export function playAlarm(id?: AlarmId, volume?: number) {
  const prefs = loadPrefs();
  const which = id ?? prefs.alarm;
  const vol = volume ?? prefs.alarmVol;
  if (which === "none" || vol <= 0) return;
  try {
    const c = ac();
    const out = c.createGain();
    out.gain.value = vol;
    out.connect(c.destination);
    const t = c.currentTime + 0.05;
    if (which === "chime") [660, 880, 990].forEach((f, i) => tone(c, out, f, t + i * 0.18, 0.6, "sine", 0.3));
    if (which === "bell")
      for (let r = 0; r < 2; r++) {
        const s = t + r * 1.1;
        tone(c, out, 523, s, 2, "sine", 0.3);
        tone(c, out, 1046, s, 1.4, "sine", 0.12);
        tone(c, out, 1569, s, 0.9, "sine", 0.06);
      }
    if (which === "marimba") [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(c, out, f, t + i * 0.13, 0.35, "triangle", 0.35));
    if (which === "birds")
      for (let i = 0; i < 6; i++) {
        const s = t + i * 0.22 + (i > 2 ? 0.4 : 0);
        const o = c.createOscillator();
        const g = c.createGain();
        o.frequency.setValueAtTime(2200, s);
        o.frequency.exponentialRampToValueAtTime(3800, s + 0.08);
        o.frequency.exponentialRampToValueAtTime(2600, s + 0.14);
        g.gain.setValueAtTime(0.0001, s);
        g.gain.exponentialRampToValueAtTime(0.15, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.15);
        o.connect(g).connect(out);
        o.start(s);
        o.stop(s + 0.2);
      }
    if (which === "beep") for (let i = 0; i < 4; i++) tone(c, out, 880, t + i * 0.25, 0.14, "square", 0.12);
  } catch {}
}

// ---------- background ambience (keeps playing while you move between pages) ----------
let amb: { id: AmbienceId; gain: GainNode; stop: () => void } | null = null;

function noiseBuffer(c: AudioContext, kind: "white" | "pink" | "brown") {
  const len = c.sampleRate * 4;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let last = 0, b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === "white") d[i] = w * 0.25;
      else if (kind === "brown") {
        last = (last + 0.02 * w) / 1.02;
        d[i] = last * 3;
      } else {
        b0 = 0.99765 * b0 + w * 0.099;
        b1 = 0.963 * b1 + w * 0.2965;
        b2 = 0.57 * b2 + w * 1.0526;
        d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.08;
      }
    }
  }
  return buf;
}

export function currentAmbience(): AmbienceId {
  return amb?.id ?? "off";
}

export function setAmbienceVolume(v: number) {
  if (amb) amb.gain.gain.setTargetAtTime(v, ac().currentTime, 0.1);
}

export function playAmbience(id: AmbienceId, volume: number) {
  stopAmbience();
  if (id === "off") return;
  const c = ac();
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.gain.setTargetAtTime(volume, c.currentTime, 0.4);
  gain.connect(c.destination);
  const src = c.createBufferSource();
  src.loop = true;
  const nodes: AudioNode[] = [];
  const extra: (() => void)[] = [];

  if (id === "white") {
    src.buffer = noiseBuffer(c, "white");
    src.connect(gain);
  } else if (id === "brown") {
    src.buffer = noiseBuffer(c, "brown");
    src.connect(gain);
  } else if (id === "rain") {
    src.buffer = noiseBuffer(c, "pink");
    const hp = c.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 400;
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 6000;
    src.connect(hp).connect(lp).connect(gain);
    nodes.push(hp, lp);
    // little drops
    const drop = () => {
      if (!amb) return;
      const t = c.currentTime;
      const o = c.createOscillator();
      const g = c.createGain();
      o.frequency.setValueAtTime(1800 + Math.random() * 2500, t);
      o.frequency.exponentialRampToValueAtTime(400, t + 0.05);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.05 * Math.random(), t + 0.005);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.06);
      o.connect(g).connect(gain);
      o.start(t);
      o.stop(t + 0.08);
    };
    const id2 = setInterval(drop, 70);
    extra.push(() => clearInterval(id2));
  } else if (id === "ocean") {
    src.buffer = noiseBuffer(c, "brown");
    const lp = c.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 900;
    const swell = c.createGain();
    swell.gain.value = 0.55;
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.09; // one wave every ~11 seconds
    const depth = c.createGain();
    depth.gain.value = 0.45;
    lfo.connect(depth).connect(swell.gain);
    lfo.start();
    src.connect(lp).connect(swell).connect(gain);
    nodes.push(lp, swell, depth);
    extra.push(() => lfo.stop());
  }
  src.start();
  amb = {
    id,
    gain,
    stop: () => {
      const t = c.currentTime;
      gain.gain.setTargetAtTime(0, t, 0.15);
      setTimeout(() => {
        try {
          src.stop();
        } catch {}
        extra.forEach((f) => f());
        gain.disconnect();
      }, 600);
    },
  };
}

export function stopAmbience() {
  amb?.stop();
  amb = null;
}

// ---------- music (MP3s the admin uploads in Squad theme; AppShell fills TRACKS) ----------
export type Track = { id?: string; title: string; artist: string; src: string; credit?: string };
export const TRACKS: Track[] = [];

let audio: HTMLAudioElement | null = null;
let trackIdx = -1;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((f) => f());

export function onMusicChange(f: () => void) {
  listeners.add(f);
  return () => {
    listeners.delete(f);
  };
}
/** Swap in the squad's playlist. Keeps the song that's playing if it's still in the list. */
export function setTracks(next: Track[]) {
  const current = trackIdx >= 0 ? TRACKS[trackIdx]?.src : null;
  TRACKS.splice(0, TRACKS.length, ...next);
  const keep = current ? TRACKS.findIndex((t) => t.src === current) : -1;
  if (current && keep < 0) stopMusic();
  else trackIdx = keep;
  notify();
}
export function stopMusic() {
  if (audio) {
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
  trackIdx = -1;
  notify();
}
export function musicState() {
  return { index: trackIdx, playing: !!audio && !audio.paused };
}
export function playTrack(i: number, volume: number) {
  if (!TRACKS.length) return;
  trackIdx = ((i % TRACKS.length) + TRACKS.length) % TRACKS.length;
  if (!audio) {
    audio = new Audio();
    audio.addEventListener("ended", () => playTrack(trackIdx + 1, audio?.volume ?? volume));
    audio.addEventListener("play", notify);
    audio.addEventListener("pause", notify);
  }
  audio.src = TRACKS[trackIdx].src;
  audio.volume = volume;
  audio.play().catch(() => {});
  notify();
}
export function toggleMusic(volume: number) {
  if (!audio || trackIdx < 0) return playTrack(0, volume);
  if (audio.paused) audio.play().catch(() => {});
  else audio.pause();
}
export function setMusicVolume(v: number) {
  if (audio) audio.volume = v;
}
