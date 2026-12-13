# Study Buddies

Study Buddies is a private study website for Farah and a small group of friends. It is invite-only: everyone signs in with Google, and new people need an invite code from the squad admin to get in. The site's mascot is Mochi, an original bunny, and the look is soft and pastel with a light and dark mode.

Live site: https://riri-studybuddy.vercel.app

## Features

Features marked **(pending)** are in an open pull request and are not on the live site until it is merged.

### Studying together

- **Focus timer.** A pomodoro timer that keeps running while you move around the site, with alarm sounds, background sounds made in code (rain, white noise and more) and a full-screen focus mode (Space pauses, Esc exits, controls fade when idle).
- **Study call.** Live tiles for every squad member showing whether they are studying, on a break, online, sleeping or offline. Presence reconnects on its own when a phone drops the connection.
- **Leaderboard and progress.** A live leaderboard ranked by hours studied, a progress page with your study history, a weekly goal and streaks, and confetti when you finish a full round or hit your goal.
- **Focus wall.** Members post what they are working on and cheer each other on.

### Study materials

- **Notes.** Shared notes with subjects. A PDF can be read in the browser so the AI can turn it into notes, flashcards or a quiz. **(pending, PR #6)** Notes attach files by a share link (Google Drive, Docs, Slides, Dropbox, OneDrive) instead of uploading them, to save storage.
- **Flashcards.** Decks with spaced repetition, a full-screen focus mode, "only cards I missed" rounds, and paste import with a preview.
- **Quizzes.** Practice mode, timed exam mode, and "practice my mistakes" rounds. Any note can be turned into a quiz in one tap.
- **AI helpers.** Turn study text or a PDF into flashcards, a quiz or tidy notes. Each person gets 30 AI requests a day.
- **Subjects.** A shared subject list with a picker, a "did you mean" warning for look-alike names, subject colors, and rename and merge for the admin.
- **Schedule.** A shared calendar of study events with colors.

### Chat and notifications

- **Group chat.** Replies, edits, @mentions, typing and seen indicators, an unread badge, Mochi reactions and stickers, and shared cards for notes, decks, quizzes and events.
- **Push notifications.** Chat messages (all, mentions only or off), a daily streak reminder at the hour you choose, and quiet hours.

### Squad and settings

- **Invite codes.** The first person to sign up becomes the admin. The admin can make a new invite code, and the profile page has a copyable invite message.
- **Profile.** Nickname, an animal avatar, weekly goal, your subjects, notification settings, and a welcome tour you can take again.
- **Color themes.** Every color comes from one `--accent` variable (see `src/app/globals.css`), so each person can pick any theme color.
- **Squad theme (pending, PR #5).** An admin page at `/theme` for a shared background picture (on Home or everywhere), uploaded music tracks, and daily quotes from Mochi. Members can turn the wallpaper and music off on their own device.

## Tech stack

- **App:** Next.js 16 (App Router), React 19, TypeScript, Tailwind CSS 4
- **Backend:** Supabase: Google sign-in, Postgres with row level security, Realtime (chat, presence, leaderboard), Storage and Edge Functions
- **PDFs:** pdf.js (`pdfjs-dist`) reads PDFs in the browser
- **AI:** Groq, called only from the `ai` edge function
- **Hosting:** Vercel (Hobby plan). Everything is chosen to stay on free plans.

## Project layout

- `src/app/(app)/` holds the signed-in pages: home, timer, room (Study call), chat, notes, flashcards, quizzes, schedule, leaderboard, progress and profile.
- `src/components/` holds shared UI: `AppShell` (sidebar, mobile bottom bar, presence), `Icon` (custom icon set), `Critters` (avatars), `Stickers`, `StudyFocus`, `Share` and more.
- `src/lib/` holds the Supabase client and helpers for AI, PDFs, push, sound, subjects and study modes.
- `public/sw.js` is the service worker for push notifications.

The UI uses the custom icon set and Critters avatars, never emojis.

## Run locally

You need Node.js 20 or newer.

```bash
cp .env.example .env.local
npm install
npm run dev
```

Then open http://localhost:3000.

Fill in these variables in `.env.local` (values come from the Supabase project's API settings; never commit them):

| Variable | What it is |
| --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | The Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | The Supabase publishable (anon) key |

Google sign-in also needs `http://localhost:3000` added to the allowed redirect URLs in Supabase Auth.

Other commands:

```bash
npm run build   # production build
npm run start   # serve the production build
npm run lint    # ESLint
```

## Supabase edge functions

These run on Supabase, not on Vercel:

| Function | What it does |
| --- | --- |
| `ai` | Turns study text into flashcards, a quiz or notes with Groq, and counts each person's daily limit |
| `notify-chat` | Sends push notifications for new chat messages, mentions and replies, and skips quiet hours |
| `streak-reminder` | Run hourly by `pg_cron`; reminds people who have not studied yet today at their chosen hour |
| `fetch-pdf` | Downloads a PDF from a share link for a signed-in squad member, so the browser can read it (pending, PR #6) |

Only `fetch-pdf` has its source in this repo (`supabase/functions/fetch-pdf`, after PR #6 merges). Deploy a function with the Supabase CLI:

```bash
supabase functions deploy fetch-pdf --project-ref <project-ref> --no-verify-jwt
```

Secrets the functions need, set as Supabase edge function secrets or in the private database schema, never in this repo:

- `GROQ_API_KEY` for the `ai` function
- The VAPID private key and the cron secret, kept in the `private.app_secrets` table

## Deploy

The site deploys on Vercel. Every push to `main` deploys to production automatically, and pull requests get preview deployments. Set the two `NEXT_PUBLIC_SUPABASE_*` variables in the Vercel project's environment settings, and add the production URL to the Supabase Auth redirect URLs.

Database changes are applied as Supabase migrations, and edge functions are deployed separately with the Supabase CLI.
