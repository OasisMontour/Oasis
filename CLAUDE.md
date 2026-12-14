# Instructions for Claude

## Authorship

All edits, creations, and additions in this repository are credited to
**Ty Christopher Black**. Before making any commit, set the git identity:

```bash
git config user.name "Ty Christopher Black"
git config user.email "tyblack2011@icloud.com"
```

- Every commit's author and committer must be Ty Christopher Black with the
  email above (Ty's own GitHub-linked address, chosen by Ty). Never use the
  repository owner's no-reply address or a school email.
- Credit lines in new files, docs, or pages name Ty Christopher Black.
- See `AUTHORS`.

## Languages (English, Spanish, Russian)

The app follows the device language (`src/i18n`). All user-visible text goes through
`tx('English text')`, `txn(n, 'one form', 'other form')` for counts, or
`txc('context', 'Word')` for words with two meanings. When adding or changing text,
add the Spanish and Russian in `src/i18n/es.ts` and `src/i18n/ru.ts` (Russian plurals
need one/few/many/other). `npm test` fails if any text is missing a translation.
Legal documents stay English only; admin pages are English only.

## Project notes (decisions made with Ty)

- The repository moved from `wyattKnn132r4tyu/Oasis` to `OasisMontour/Oasis`. Open PRs there.
- Security: the CSP in `vercel.json` is enforced (not report-only). Any new outside host (video,
  images, scripts) must be added to it or the browser blocks it.
- Lesson videos: YouTube, or direct video files (.mp4/.webm/.ogv/.m4v) from .gov, .edu, .mil,
  archive.org and Wikimedia Commons only. The allowed hosts are in three places that must match:
  `is_allowed_video_url()` (SQL), `src/lib/videoFile.ts` and `media-src` in `vercel.json`.
- Dark/light mode follows the device by default ("Match my device").
- Class games (`/teacher/games`, `/student/games`, `/student/join`): live games with a 6-digit code
  (Speed race, Team race, Coin rush) and solo practice. Questions come from lessons, the editor, or
  Kahoot/Blooket/Gimkit spreadsheet templates (CSV or pasted cells; `src/lib/quizImport.ts`).
- Caravan (map mode, `src/lib/caravan.ts`, `20261204000000_caravan.sql`): teams walk a fixed 32x19 map;
  steps cost water, wells ask questions (+5 water), relics carried to camp score. The server checks every
  step and the walking speed; clients send steps about once a second (no Realtime, to stay in the free
  tier's limits). The map lives only in `caravan_map()` in SQL; the client gets it on the first sync.
- Games switch (Dec 14, Wyatt): the pilot is video lessons only. Games, Caravan and characters are hidden
  and refused by the server until an admin turns them on in /admin (`app_settings.games_enabled`, default off,
  `20261206000000_games_flag.sql`). Game entry RPCs are thin wrappers over `*_ungated` functions: if you
  `create or replace` one of them, keep the `perform require_games();` line (`47_games_flag_test.sql` checks).
  New game pages use `<RequireRole ... games>`; new game nav links check `gamesOn`.
- Ty chose: students can make sets and host games, always on, open to any signed-in student with
  the code (other schools too), no teacher review, only a basic word filter. Teacher-hosted games
  stay limited to the teacher's class. The privacy docs say this; keep them accurate if it changes.
- The Oasis logo links to the signed-in person's home page.
- Testing: `npm test`, `npm run lint`, `npm run build`, and `npm run test:db` (the database tests
  need Postgres and must run as a non-root user).
