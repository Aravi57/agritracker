# AgriTracker

Live at https://aravi57.github.io/agritracker/.

Farm records in English and Tamil: plots and crops, money, labour, tasks, animals, supplies, photos and weather.
A mobile-only website (React, TypeScript, Vite, Tailwind) on Supabase Postgres.

## Run

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # output in dist/
```

Copy `.env.example` to `.env`. All values end up in the public site.

## Access

There is no login or link. The site opens one farm using `VITE_FARM_KEY`, which is part of the public site,
so **anyone who finds the site can see and change that farm's records**. The key cannot reach other farms or tables.

```bash
npm run farm -- create "Farm name"   # writes a key to farm-key.txt; needs DATABASE_URL
npm run farm -- reset  "Farm name"   # new key; then update .env and .github/workflows/deploy.yml
```

## Database

`supabase/migrations/001_agritracker.sql`, applied with `node scripts/migrate.mjs <file>`.
Every table starts with `at_` because the Supabase project is shared.

Photos are JPEGs in `at_photos` (at most 400 per farm, 500 with deleted ones, about 300 KB each) and are not part of the backup file.
Weather comes from [Open-Meteo](https://open-meteo.com/) (free for non-commercial use); the place is kept only in the browser.

Deletes made on the site go to `at_trash` for 30 days (More, Recently deleted). Edits are not kept.

## Test

- `npm test`: dates, repeating tasks, profit, stock
- `npm run test:db`: access rules on the real database; everything is rolled back
