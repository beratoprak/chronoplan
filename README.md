# Epoche

An offline-first planner for tasks, calendar and notes, with a study module that builds a weekly revision plan. I built it for my own university schedule and use it as an installed web app.

**[Open the demo](https://chronoplan-three.vercel.app/demo)** (sample data, no sign-in). The interface is in Turkish.

**Stack:** Next.js 14 (App Router), TypeScript in strict mode, React 18, Zustand, Supabase (Postgres, Auth), BlockNote, Tailwind CSS, Vitest.

## What it does

- Day, week and month views, with recurring events and tasks scheduled into time slots
- A block editor for notes, with `[[links]]` between notes and backlinks
- PDF reading next to your notes, with highlights
- A weekly study planner that spreads exam topics over the available days
- Flashcards scheduled with a simplified SM-2 algorithm
- Installable, with an offline page and web push reminders
- Export to JSON, CSV, Markdown and ICS

## Where to look in the code

| Topic | File |
|---|---|
| Offline write queue | [`src/lib/supabase-sync.ts`](src/lib/supabase-sync.ts) |
| Merging local and remote changes | [`src/lib/planner.ts`](src/lib/planner.ts), `mergeEntities` |
| Weekly study planner | [`src/lib/haftalik-plan.ts`](src/lib/haftalik-plan.ts) |
| Spaced repetition | [`src/lib/spaced-repetition.ts`](src/lib/spaced-repetition.ts) |
| Signed, short-lived video URLs | [`src/app/api/oys-video/route.ts`](src/app/api/oys-video/route.ts) |
| Database schema and access rules | [`supabase/`](supabase) |

## Design decisions

**Writes go through a queue.** Each change is saved in the browser first and then sent to Supabase, so edits made offline are sent when the connection returns. Failed writes are retried with increasing delays. After six failures a write is set aside, so one bad record cannot block the rest.

**Deletes are recorded, not just applied.** Each delete keeps a timestamp. If another device edited the item after it was deleted, the edit wins and the item comes back. Otherwise the newest version wins.

**Planning logic is kept pure.** The planner and the flashcard scheduler take the current date as an argument and make no network calls, which keeps their rules easy to test.

**Each user can only reach their own rows.** Postgres row-level security enforces this in the database, not only in the interface.

## Run it locally

```bash
npm install
npm run dev
```

Open `http://localhost:3000` for an empty planner, or `/demo` for one with sample data. No environment variables are needed: without Supabase keys, the app keeps its data in the browser.

To turn on accounts and sync, copy `.env.local.example` to `.env.local`, add your Supabase URL and anon key, and run `supabase/schema.sql` followed by the numbered migrations.

## Tests

```bash
npm test
npx tsc --noEmit
```

There are 265 unit tests. They cover the planner, merge rules, recurring events, spaced repetition, note parsing and data migrations.

## Current limits

- There are no end-to-end tests yet, and the write queue has no unit tests of its own.
- Code comments and commit messages are in Turkish.
- Course data comes from a separate private service, so the study module shows only sample data in the demo.

## About

Built by [Bera Toprak](https://github.com/beratoprak), co-founder of [Eskiz Studio](https://eskizstudio.com.tr). I use AI coding tools in my workflow; the project rules they follow are in [`CLAUDE.md`](CLAUDE.md).
