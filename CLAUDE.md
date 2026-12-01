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
