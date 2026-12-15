"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Icon } from "@/components/Icon";
import { Mascot } from "@/components/Mascot";
import { TRACKS, loadPrefs, musicState, onMusicChange, toggleMusic } from "@/lib/sound";
import { BackdropMedia, type Media, type SiteTheme, useDevicePrefs } from "@/lib/squadTheme";

/** The room's background with today's quote on top. Used on Home and as the admin's live preview. */
export function QuoteBanner({
  site,
  background,
  quote,
  editLabel,
  className = "",
}: {
  site: SiteTheme;
  background: Media | null;
  quote: { body: string; author: string };
  /** Shows a pencil linking to the room theme page, with this label. */
  editLabel?: string;
  className?: string;
}) {
  const device = useDevicePrefs();
  const [music, setMusic] = useState({ index: -1, playing: false, count: 0 });
  useEffect(() => {
    const read = () => setMusic({ ...musicState(), count: TRACKS.length });
    read();
    return onMusicChange(read);
  }, []);

  if (!site.show_quote && !background) return null;
  const showBg = !!background && device.wallpaper;
  const song = music.index >= 0 ? TRACKS[music.index] : null;

  return (
    <section
      className={`relative isolate overflow-hidden rounded-[1.5rem] border-[1.5px] border-line ${showBg ? "min-h-56 sm:min-h-64" : "min-h-40 bg-softer"} ${className}`}
      aria-label="Quote of the day"
    >
      {showBg && (
        <>
          <BackdropMedia media={background!} className="-z-10" />
          {/* a soft dark wash plus a stronger fade where the words sit, so text is readable on any picture */}
          <div className="absolute inset-0 -z-10 bg-[#1b1626]" style={{ opacity: site.dim }} />
          <div className="absolute inset-x-0 bottom-0 -z-10 h-3/4 bg-gradient-to-t from-black/45 to-transparent" />
        </>
      )}
      <div className={`flex h-full min-h-[inherit] flex-col justify-end gap-3 p-6 sm:p-8 ${showBg ? "text-white" : ""}`}>
        <div className="flex items-start justify-between gap-3">
          <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold tracking-widest ${showBg ? "bg-white/20 backdrop-blur" : "bg-surface text-accent-ink"}`}>
            <Icon name="quote" size={14} /> TODAY&apos;S QUOTE
          </span>
          <div className="flex items-center gap-1.5">
            {device.music && music.count > 0 && (
              <button
                onClick={() => toggleMusic(loadPrefs().musicVol)}
                className={`inline-flex max-w-48 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-bold transition ${showBg ? "bg-white/20 backdrop-blur hover:bg-white/30" : "bg-surface hover:bg-soft"}`}
                aria-label={music.playing ? "Pause room music" : "Play room music"}
              >
                <Icon name={music.playing ? "pause" : "music"} size={15} />
                <span className="truncate">{music.playing && song ? song.title : "Room music"}</span>
              </button>
            )}
            {editLabel && (
              <Link
                href="/theme"
                className={`grid size-8 place-items-center rounded-full transition ${showBg ? "bg-white/20 backdrop-blur hover:bg-white/30" : "bg-surface hover:bg-soft"}`}
                aria-label={editLabel}
                title={editLabel}
              >
                <Icon name="edit" size={15} />
              </Link>
            )}
          </div>
        </div>
        {site.show_quote && (
          <div className="mt-auto flex items-end gap-3">
            {!showBg && <div className="hidden shrink-0 sm:block"><Mascot size={56} /></div>}
            <figure className="min-w-0">
              <blockquote className={`font-display text-2xl font-bold leading-snug sm:text-3xl ${showBg ? "[text-shadow:0_2px_12px_rgba(0,0,0,.35)]" : ""}`}>
                &ldquo;{quote.body}&rdquo;
              </blockquote>
              {quote.author && <figcaption className={`mt-1 text-sm font-semibold ${showBg ? "text-white/85" : "text-muted"}`}>— {quote.author}</figcaption>}
            </figure>
          </div>
        )}
      </div>
    </section>
  );
}
