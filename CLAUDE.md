# Instructions for Claude

## Authorship

All edits, creations, and additions in this repository are credited to
**Ty Christopher Black**. Before making any commit, set the git identity:

```bash
git config user.name "Ty Christopher Black"
git config user.email "96189509+wyattKnn132r4tyu@users.noreply.github.com"
```

- Every commit's author must be Ty Christopher Black (use the no-reply email
  above; never a personal or school email).
- Credit lines in new files, docs, or pages name Ty Christopher Black.
- See `AUTHORS`.

## Languages (English, Spanish, Russian)

The app follows the device language (`src/i18n`). All user-visible text goes through
`tx('English text')`, `txn(n, 'one form', 'other form')` for counts, or
`txc('context', 'Word')` for words with two meanings. When adding or changing text,
add the Spanish and Russian in `src/i18n/es.ts` and `src/i18n/ru.ts` (Russian plurals
need one/few/many/other). `npm test` fails if any text is missing a translation.
Legal documents stay English only; admin pages are English only.
