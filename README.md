# Kestly

Course schedule builder for Nazarbayev University. It uses the registrar's newest published schedule, shows live seat numbers and checks for clashes. No accounts: plans stay in the browser.

**Live:** https://kestly.pages.dev

## Features

- **Planner:** search courses by code or title, filter by level, pick one section per type (lecture, lab, recitation…) on a weekly grid. Hovering a section in the picker previews it on the grid; clashes and unpicked types are flagged; credits and weekly hours are totalled.
- **Live seats:** enrolled / capacity for every section, refreshed every minute.
- **Accessibility:** high contrast, and palettes for red-, green- and blue-blind vision, for the whole site and the PDF (Settings > General).
- **Change notices:** if a course in your plan changes teacher, time, room, capacity or sections, a notice lists what changed. A change must persist across two readings a minute apart before it is shown.
- **Export:** PDF (A4, colour or black and white with hatching, white or black page, portrait or landscape), calendar file (.ics, with a shortcut to Google Calendar import), plain text.
- **Registration map:** registration rounds and deadlines on a timeline, per year of study.
- Light and dark themes; compact mode that fits the week on one screen; works on phones.

## How it works

```
Supabase pg_cron ── every minute ──> Edge Function `sync`
    downloads the registrar's schedule (.xls), parses it, publishes to Storage:
        terms.json         terms found on the registrar's page
        term-<id>.json     courses and sections (rewritten only when they change)
        places-<id>.json   enrolled / capacity per section, with check times
                                   │
Static site (Vite + React) ────────┘ reads those files; falls back to public/data
```

- **Sync:** the function reads the registrar every 15 seconds for 5 minutes after a registration opening, every minute for the rest of that hour, otherwise every 5 minutes (10 at night). It always reads at 10 seconds past each hour (registration rounds open on the hour) and, in the day, 60 and 30 seconds before it. When registration closes (the add deadline) it stops, after one last read right then and another right after the withdrawal deadline. It keeps the last good data if the registrar fails or returns a truncated file. New terms are picked up from the [course schedules page](https://registrar.nu.edu.kz/course-schedules) within an hour; past terms are downloaded once and then stay frozen.
- **Security:** only the cron job can run the function: it sends a shared secret header, kept in Supabase Vault. The site sets a strict Content Security Policy (`public/_headers`).
- **Site:** polls the seat-number file every minute while the tab is visible and hourly when it isn't, and revalidates the schedule file every 5 minutes (a 304 when nothing changed). Plans are saved in `localStorage`, per term.

## Code

| Path | What |
|---|---|
| `src/App.tsx` | page layout, search, plan |
| `src/components/` | calendar, registration map, change notice, dialogs, menus |
| `src/lib/data.ts` | loading and polling |
| `src/lib/changes.ts` | change detection |
| `src/lib/pdf.ts` | PDF writer (no library) |
| `src/lib/export.ts` | .ics and text export |
| `src/lib/keydates.ts` | registration dates, typed in from the registrar's PDFs |
| `supabase/functions/_shared/schedule.ts` | registrar file parser, shared by the function, the site and the tests |
| `supabase/functions/sync/` | the sync function |
| `supabase/migrations/` | tables, storage bucket, cron job |
| `scripts/build-data.mjs` | builds the fallback snapshot in `public/data` |

## Develop

```
npm install
npm run dev      # http://localhost:5180, using the data URL in .env
npm test         # parser, export and change-detection tests (Vitest)
npm run build    # type-check and build to dist/
npm run data     # refresh public/data from the registrar
```

## Run your own copy

1. Create a Supabase project and link it: `npx supabase link --project-ref <ref>`.
2. Replace the project URL `https://gtvunjvhkiikfkhgblrj.supabase.co` with yours in `.env`, in `public/_headers` (CSP `connect-src`) and in the cron jobs in `supabase/migrations`.
3. Pick a random secret. Store it in Vault as `kestly_sync_secret` (SQL: `select vault.create_secret('<secret>', 'kestly_sync_secret');`) and as a function secret: `npx supabase secrets set SYNC_SECRET=<secret>`.
4. `npx supabase db push`, then `npx supabase functions deploy sync`.
5. `npm run build` and host `dist/` on any static host. `public/_headers` uses the Cloudflare Pages / Netlify format.

Registration dates are not published in a machine-readable form; add each term's dates to `src/lib/keydates.ts` by hand.

## Licence

MIT. SheetJS, vendored in `supabase/functions/_shared/vendor`, is Apache-2.0.

Unofficial; not affiliated with Nazarbayev University.
