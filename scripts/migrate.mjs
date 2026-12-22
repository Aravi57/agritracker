// node scripts/migrate.mjs supabase/migrations/001_agritracker.sql   (all or nothing)
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'
const ca = process.env.SUPABASE_CA_CERT ?? readFileSync(join(homedir(), '.supabase', 'prod-ca-2021.crt'), 'utf8')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { ca } })
await db.connect()
try {
  await db.query('begin')
  await db.query(readFileSync(process.argv[2], 'utf8'))
  await db.query('commit')
  console.log('Applied', process.argv[2])
} finally { await db.end() }
