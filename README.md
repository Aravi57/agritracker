# AgriTracker

Live at https://aravi57.github.io/agritracker/ (needs the farm's private link).

Private farm records in English and Tamil: plots and crops, money, tasks, animals and supplies.
A mobile-only website (React, TypeScript, Vite, Tailwind) on Supabase Postgres.

## Run

```bash
npm install
npm run dev      # http://localhost:5180
npm run build    # output in dist/
```

Copy `.env.example` to `.env`. Both values are public; the publishable key can only call the four `at_*` functions.

## Access

There is no login. A farm opens with a private link (`/#k=...`); anyone who has it can see and change that farm.
The database keeps only a hash of the key. Scripts need `DATABASE_URL`:

```bash
npm run farm -- create "Farm name"   # writes family-link.txt (ignored by git)
npm run farm -- reset  "Farm name"   # new link if every phone has lost it
```

## Database

`supabase/migrations/001_agritracker.sql`, applied with `node scripts/migrate.mjs <file>`.
Every table starts with `at_` because the Supabase project is shared.

## Test

- `npm test`: dates, repeating tasks, profit, stock
- `npm run test:db`: access rules on the real database; everything is rolled back
