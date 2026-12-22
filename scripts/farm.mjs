// npm run farm -- create "Farm name" [file]   make a farm and write its private link key
// npm run farm -- reset  "Farm name" [file]   replace a lost link
// npm run farm -- delete "Farm name"          delete the farm and everything in it
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

const [cmd, name, file = 'family-link.txt'] = process.argv.slice(2)
if (!['create', 'reset', 'delete'].includes(cmd) || !name) throw new Error('Usage: create|reset|delete "Farm name" [file]')

const ca = process.env.SUPABASE_CA_CERT ?? readFileSync(join(homedir(), '.supabase', 'prod-ca-2021.crt'), 'utf8')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { ca } })
await db.connect()
try {
  const key = randomBytes(32).toString('base64url')
  const hash = createHash('sha256').update(key).digest('hex')
  const { rows } = await db.query('select id from at_farms where name = $1', [name])
  if (cmd === 'create') {
    if (rows.length) throw new Error('A farm with that name exists. Use reset for a new link.')
    await db.query('begin')
    const farm = (await db.query('insert into at_farms (name, key_hash) values ($1, $2) returning id', [name, hash])).rows[0].id
    const crops = [
      ['coconut', 'Coconut', 'தென்னை', [], ['nos']],
      ['banana', 'Banana', 'வாழை', [], ['bunch', 'kg']],
      ['nutmeg', 'Nutmeg', 'ஜாதிக்காய்', ['nut', 'mace'], ['kg']],
      ['areca', 'Betel nut', 'பாக்கு', ['raw', 'dried'], ['kg']],
    ]
    for (const c of crops)
      await db.query('insert into at_crops (id, farm_id, code, name, name_ta, products, units) values ($1,$2,$3,$4,$5,$6,$7)', [randomUUID(), farm, ...c])
    await db.query('commit')
  } else {
    if (rows.length !== 1) throw new Error(`Expected one farm with that name, found ${rows.length}`)
    if (cmd === 'reset') await db.query('update at_farms set key_hash = $1 where id = $2', [hash, rows[0].id])
    else await db.query('delete from at_farms where id = $1', [rows[0].id])
  }
  if (cmd !== 'delete') {
    writeFileSync(file, `https://aravi57.github.io/agritracker/#k=${key}\n`)
    console.log(`Private link written to ${file}`)
  } else console.log('Deleted')
} finally {
  await db.end()
}
