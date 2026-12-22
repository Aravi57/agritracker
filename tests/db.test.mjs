// Runs against the real database inside transactions that are always rolled back.
import test, { after, before } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import pg from 'pg'

const ca = process.env.SUPABASE_CA_CERT ?? readFileSync(join(homedir(), '.supabase', 'prod-ca-2021.crt'), 'utf8')
const db = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { ca } })
before(() => db.connect())
after(() => db.end())

const KEY_A = 'test-a-'.padEnd(48, 'a'), KEY_B = 'test-b-'.padEnd(48, 'b')
const hash = (k) => createHash('sha256').update(k).digest('hex')
const apply = async (key, ops) => (await db.query('select at_apply($1,$2) d', [key, JSON.stringify(ops)])).rows[0].d
const load = async (key) => (await db.query('select at_load($1) d', [key])).rows[0].d
const plot = (id, name = 'P') => ({ op: 'save', table: 'plots', row: { id, name, area: 10, area_unit: 'cent' } })

async function fails(fn, pattern) {
  await db.query('savepoint s')
  await assert.rejects(fn, pattern)
  await db.query('rollback to s')
}
const scenario = (name, fn) => test(name, async () => {
  await db.query('begin')
  try {
    await db.query('insert into at_farms (name, key_hash) values ($1,$2),($3,$4)', ['Test A', hash(KEY_A), 'Test B', hash(KEY_B)])
    await db.query('set local role anon')
    await fn()
  } finally { await db.query('rollback') }
})

scenario('visitors cannot reach tables or use a wrong key', async () => {
  const { rows } = await db.query(`select relname from pg_class where relname like 'at\\_%' and relkind = 'r'
    and (not relrowsecurity or has_table_privilege('anon', oid, 'select,insert,update,delete')
      or has_table_privilege('authenticated', oid, 'select,insert,update,delete'))`)
  assert.deepEqual(rows, [])
  await fails(() => db.query('select * from at_money'), /permission denied/)
  await fails(() => load('wrong'), /bad_key/)
  await fails(() => load(null), /bad_key/)
  await fails(() => db.query('select at_farm_id($1)', [KEY_A]), /permission denied/)
})

scenario('save, edit and delete', async () => {
  const id = randomUUID()
  await apply(KEY_A, [plot(id)])
  let d = await apply(KEY_A, [plot(id, 'Renamed')])
  assert.equal(d.plots.length, 1)
  assert.equal(d.plots[0].name, 'Renamed')
  assert.equal('farm_id' in d.plots[0], false)
  d = await apply(KEY_A, [{ op: 'delete', table: 'plots', id }])
  assert.equal(d.plots.length, 0)
})

scenario('one farm cannot see, change or link to another', async () => {
  const id = randomUUID()
  await apply(KEY_A, [plot(id)])
  assert.equal((await load(KEY_B)).plots.length, 0)
  await fails(() => apply(KEY_B, [plot(id, 'Stolen')]), /not_found/)
  await apply(KEY_B, [{ op: 'delete', table: 'plots', id }])
  assert.equal((await load(KEY_A)).plots[0].name, 'P')
  await fails(() => apply(KEY_B, [{ op: 'save', table: 'tasks', row: { id: randomUUID(), title: 'x', due_on: '2026-01-01', plot_id: id } }]), /foreign key/)
})

scenario('a failed step undoes the whole batch; other tables are refused', async () => {
  await fails(() => apply(KEY_A, [plot(randomUUID()), { op: 'save', table: 'money', row: { id: randomUUID(), kind: 'expense', amount: -5, on_date: '2026-01-01', category: 'other' } }]), /check constraint/)
  assert.equal((await load(KEY_A)).plots.length, 0)
  await fails(() => apply(KEY_A, [{ op: 'delete', table: 'farms', id: randomUUID() }]), /bad_table/)
})

scenario('deleting a plot keeps its money records', async () => {
  const id = randomUUID()
  await apply(KEY_A, [plot(id), { op: 'save', table: 'money', row: { id: randomUUID(), kind: 'expense', amount: 50, on_date: '2026-01-01', category: 'other', plot_id: id } }])
  const d = await apply(KEY_A, [{ op: 'delete', table: 'plots', id }])
  assert.equal(d.money.length, 1)
  assert.equal(d.money[0].plot_id, null)
})

scenario('visitors cannot change the farm key', async () => {
  await fails(() => db.query('select at_change_key($1,$2)', [KEY_A, 'new-'.padEnd(48, 'n')]), /permission denied/)
})

scenario('loaded records can be saved back exactly after a delete', async () => {
  const id = randomUUID(), crop = randomUUID(), planting = randomUUID()
  const before = await apply(KEY_A, [plot(id),
    { op: 'save', table: 'crops', row: { id: crop, name: 'C', products: ['nut', 'mace'], units: ['kg'] } },
    { op: 'save', table: 'plantings', row: { id: planting, plot_id: id, crop_id: crop, plants: 5, cycle: 2 } },
    { op: 'save', table: 'harvests', row: { id: randomUUID(), planting_id: planting, on_date: '2026-01-01', product: 'nut', qty: 1.25, unit: 'kg', cycle: 2 } }])
  await apply(KEY_A, [{ op: 'delete', table: 'plots', id }])
  const after = await apply(KEY_A, ['crops', 'plots', 'plantings', 'harvests'].flatMap((table) => before[table].map((row) => ({ op: 'save', table, row }))))
  const strip = (d) => JSON.parse(JSON.stringify(d, (k, v) => (k === 'created_at' ? undefined : v)))
  assert.deepEqual(strip(after), strip(before))
})

scenario('labour: one record per day; deleting a worker keeps the money paid', async () => {
  const w = randomUUID(), pay = randomUUID()
  const work = () => ({ op: 'save', table: 'work', row: { id: randomUUID(), worker_id: w, on_date: '2026-01-01', days: 0.5, wage: 700 } })
  await apply(KEY_A, [{ op: 'save', table: 'workers', row: { id: w, name: 'W', daily_wage: 700 } }, work(),
    { op: 'save', table: 'money', row: { id: pay, kind: 'expense', amount: 300, on_date: '2026-01-01', category: 'labour', worker_id: w } }])
  await fails(() => apply(KEY_A, [work()]), /duplicate key/)
  await fails(() => apply(KEY_A, [{ op: 'save', table: 'money', row: { id: randomUUID(), kind: 'income', amount: 10, received: 11, on_date: '2026-01-01', category: 'other' } }]), /received_ok/)
  const d = await apply(KEY_A, [{ op: 'delete', table: 'workers', id: w }])
  assert.deepEqual([d.work.length, d.money[0].id, d.money[0].worker_id], [0, pay, null])
})

scenario('photos: checked, private to the farm, removed with their record', async () => {
  const p = randomUUID(), id = randomUUID()
  const jpeg = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(200, 7)]).toString('base64')
  const add = (key, data, owner = 'plot', pid = id, oid = p) => db.query('select at_add_photo($1,$2,$3,$4,$5,$6) d', [key, pid, owner, oid, 'Me', data])
  const get = async (key) => (await db.query('select at_photo($1,$2) d', [key, id])).rows[0].d
  await apply(KEY_A, [plot(p)])
  await fails(() => add(KEY_A, Buffer.alloc(200, 1).toString('base64')), /not_a_jpeg/)
  await fails(() => add(KEY_A, 'A'.repeat(400004)), /photo_too_big/)
  await fails(() => add(KEY_A, jpeg, 'farm'), /bad_owner/)
  await fails(() => add(KEY_B, jpeg), /foreign key/)
  await add(KEY_A, jpeg)
  const again = (await add(KEY_A, jpeg)).rows[0].d
  assert.deepEqual([again.photos.length, again.photos[0].plot_id, 'data' in again.photos[0]], [1, p, false])
  assert.equal(await get(KEY_A), jpeg)
  assert.equal(await get(KEY_B), null)
  await db.query('select at_delete_photo($1,$2)', [KEY_B, id])
  assert.equal((await load(KEY_A)).photos.length, 1)
  assert.equal((await apply(KEY_A, [{ op: 'delete', table: 'plots', id: p }])).photos.length, 0)
})

const deleted = async (key) => (await db.query('select at_deleted($1) d', [key])).rows[0].d
const undelete = async (key, batch) => (await db.query('select at_undelete($1,$2) d', [key, batch])).rows[0].d
const save = (table, row) => ({ op: 'save', table, row })
const del = (table, id, by) => ({ op: 'delete', table, id, by })
const JPEG = Buffer.concat([Buffer.from('ffd8ff', 'hex'), Buffer.alloc(200, 7)]).toString('base64')

scenario('a deleted plot comes back with its crops, harvests, photos and links', async () => {
  const [p, c, pl, m, ph] = Array.from({ length: 5 }, () => randomUUID())
  await apply(KEY_A, [plot(p), save('crops', { id: c, name: 'C', products: ['nut'], units: ['kg'] }), save('plantings', { id: pl, plot_id: p, crop_id: c, cycle: 1 }),
    save('harvests', { id: randomUUID(), planting_id: pl, on_date: '2026-01-01', qty: 2.5, unit: 'kg', cycle: 1 }),
    save('money', { id: m, kind: 'expense', amount: 50, on_date: '2026-01-01', category: 'other', plot_id: p, crop_id: c })])
  const before = (await db.query('select at_add_photo($1,$2,$3,$4,$5,$6) d', [KEY_A, ph, 'plot', p, 'Me', JPEG])).rows[0].d
  const gone = await apply(KEY_A, [del('plots', p, 'Appa')])
  assert.deepEqual([gone.plots.length, gone.plantings.length, gone.harvests.length, gone.photos.length, gone.money[0].plot_id], [0, 0, 0, 0, null])
  const [t, ...rest] = await deleted(KEY_A)
  assert.deepEqual([rest.length, t.table, t.row.name, t.with_it, t.deleted_by, 'farm_id' in t.row], [0, 'plots', 'P', 3, 'Appa', false])
  assert.deepEqual(await deleted(KEY_B), [])
  await undelete(KEY_B, t.batch)
  assert.equal((await load(KEY_A)).plots.length, 0)
  assert.deepEqual(await undelete(KEY_A, t.batch), before)
  assert.equal((await db.query('select at_photo($1,$2) d', [KEY_A, ph])).rows[0].d, JPEG)
  assert.deepEqual(await deleted(KEY_A), [])
})

scenario('undelete explains what blocks it and drops links to things since deleted', async () => {
  const [p, c, pl, h, m, w] = Array.from({ length: 6 }, () => randomUUID())
  await apply(KEY_A, [plot(p), save('crops', { id: c, name: 'C', products: [], units: ['kg'] }), save('plantings', { id: pl, plot_id: p, crop_id: c, cycle: 1 }),
    save('harvests', { id: h, planting_id: pl, on_date: '2026-01-01', qty: 1, unit: 'kg', cycle: 1 }),
    save('money', { id: m, kind: 'expense', amount: 5, on_date: '2026-01-01', category: 'other', plot_id: p }), save('workers', { id: w, name: 'W', daily_wage: 5 })])
  await apply(KEY_A, [del('harvests', h)]); await apply(KEY_A, [del('money', m)]); await apply(KEY_A, [del('plots', p)])
  const list = await deleted(KEY_A)
  const of = (t) => list.find((x) => x.table === t).batch
  await fails(() => undelete(KEY_A, of('harvests')), /needs_parent/)
  assert.equal((await undelete(KEY_A, of('money'))).money[0].plot_id, null)
  await undelete(KEY_A, of('plots'))
  assert.equal((await undelete(KEY_A, of('harvests'))).harvests.length, 1)
  const day = () => save('work', { id: randomUUID(), worker_id: w, on_date: '2026-01-01', days: 1, wage: 5 })
  const first = day()
  await apply(KEY_A, [first]); await apply(KEY_A, [del('work', first.row.id)]); await apply(KEY_A, [day()])
  await fails(async () => undelete(KEY_A, (await deleted(KEY_A))[0].batch), /already_replaced/)
})

scenario('deleted records expire after 30 days; removing a farm still works', async () => {
  const p = randomUUID(), q = randomUUID()
  await apply(KEY_A, [plot(p), plot(q)]); await apply(KEY_A, [del('plots', p)])
  await fails(() => db.query('select * from at_trash'), /permission denied/)
  await db.query('reset role')
  await db.query("update at_trash set deleted_at = now() - interval '31 days' where farm_id = (select id from at_farms where name = 'Test A' and key_hash = $1)", [hash(KEY_A)])
  assert.deepEqual(await deleted(KEY_A), [])
  await apply(KEY_A, [del('plots', q)])
  assert.equal((await db.query('select count(*)::int n from at_trash t join at_farms f on f.id = t.farm_id where f.key_hash = $1', [hash(KEY_A)])).rows[0].n, 1)
  await db.query('delete from at_farms where key_hash = $1', [hash(KEY_A)])
})
