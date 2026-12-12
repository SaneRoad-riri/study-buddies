# Study Buddies

A cute study website for a small group of friends: focus timer, leaderboard, shared notes, flashcards, quizzes, schedule and group chat.

- **App:** Next.js (App Router) + Tailwind CSS, hosted on Vercel
- **Backend:** Supabase (Google login, Postgres, realtime)

## Run locally

```bash
cp .env.example .env.local   # fill in the Supabase URL and publishable key
npm install
npm run dev
```

## Theme

Every color comes from one `--accent` variable (see `src/app/globals.css`), so users can pick any color in the theme picker. Their choice is saved in the browser.
