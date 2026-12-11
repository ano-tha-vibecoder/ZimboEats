// Runs every Supabase migration + seed in an in-process Postgres (PGlite) and tests the
// business rules and Row Level Security as real roles (anon / authenticated buyer / cook / admin).
// Supabase-specific pieces (auth schema, auth.uid(), roles) are stubbed minimally.
// Usage: pnpm db:test
import { PGlite } from '@electric-sql/pglite'
import { readFileSync, readdirSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'supabase')
const db = new PGlite()

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text, is_anonymous boolean not null default false, created_at timestamptz default now());
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`)

for (const f of readdirSync(join(root, 'migrations')).sort()) {
  try {
    await db.exec(readFileSync(join(root, 'migrations', f), 'utf8'))
  } catch (e) {
    console.error(`✗ migration ${f} failed:`, e.message)
    process.exit(1)
  }
  console.log(`✓ migration ${f}`)
}
await db.exec(readFileSync(join(root, 'seed.sql'), 'utf8'))
console.log('✓ seed.sql')

// Make every demo cook open regardless of when the tests run.
await db.exec(`update public.cooks set serves_from = '00:00', serves_until = '23:59:59'`)

// ---------- helpers ----------
const BUYER = '11111111-1111-4111-8111-111111111111'
const BUYER2 = '22222222-2222-4222-8222-222222222222'
const ADMIN = '33333333-3333-4333-8333-333333333333'
const APPLICANT = '44444444-4444-4444-8444-444444444444'
const COOK_KUDA = '00000000-0000-4000-8000-000000000002'
const COOK_RUDO = '00000000-0000-4000-8000-000000000003'
const ANON_U = '99999999-9999-4999-8999-999999999999'
await db.exec(`insert into auth.users (id, is_anonymous) values ('${BUYER}', false), ('${BUYER2}', false), ('${ADMIN}', false), ('${APPLICANT}', false), ('${ANON_U}', true);
               insert into public.admins (user_id, role) values ('${ADMIN}', 'SUPER');`)

/** Run SQL as a role + user inside a transaction (like a PostgREST request). */
async function as(uid, sql, params = []) {
  return db.transaction(async (tx) => {
    await tx.query(`select set_config('role', $1, true), set_config('request.jwt.claim.sub', $2, true)`, [uid ? 'authenticated' : 'anon', uid ?? ''])
    return (await tx.query(sql, params)).rows
  })
}

let passed = 0
let failed = 0
async function test(name, fn) {
  try {
    await fn()
    passed++
    console.log(`  ✓ ${name}`)
  } catch (e) {
    failed++
    console.log(`  ✗ ${name}\n      ${e.message}`)
  }
}
function eq(a, b, msg = '') {
  if (JSON.stringify(a) !== JSON.stringify(b)) throw new Error(`${msg} expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)
}
async function rejects(p, re) {
  try {
    await p
  } catch (e) {
    if (re && !re.test(e.message)) throw new Error(`wrong error: ${e.message}`)
    return
  }
  throw new Error('expected an error, but it succeeded')
}

const cookId = async (owner) => (await db.query(`select id from public.cooks where owner_id = $1`, [owner])).rows[0].id
const item = async (name) => (await db.query(`select id, plates_left from public.menu_items where name = $1`, [name])).rows[0]
const kuda = await cookId(COOK_KUDA)
const rudo = await cookId(COOK_RUDO)
const bowl = await item('Rice & chicken bowl')
const muffin = await item('Chocolate muffin')

const place = (uid, key, cook, lines, opts = {}) =>
  as(
    uid,
    `select * from public.place_order($1, $2, $3::jsonb, $4, $5, $6::public.fulfilment, $7, $8, $9, $10::public.payment_method)`,
    [key, cook, JSON.stringify(lines), opts.name ?? 'Test Buyer', opts.phone ?? '077 123 4567', opts.fulfilment ?? 'DELIVERY',
     opts.fulfilment === 'PICKUP' ? null : opts.spot ?? 'cut-hostels', opts.details ?? 'Block C room 14', opts.notes ?? '', opts.pay ?? 'CASH'],
  ).then((r) => r[0])

const move = (uid, orderId, to, reason = null) =>
  as(uid, `select * from public.transition_order($1, $2::public.order_status, $3)`, [orderId, to, reason]).then((r) => r[0])

// ---------- tests ----------
console.log('\nPublic access (anon)')
await test('anon sees approved cooks and menus', async () => {
  eq((await as(null, `select count(*)::int n from public.cooks`))[0].n, 4)
  eq((await as(null, `select count(*)::int n from public.menu_items`))[0].n, 13)
})
await test('anon cannot read cook private data', () => rejects(as(null, `select * from public.cook_private`), /permission denied/))
await test('anon cannot read orders', () => rejects(as(null, `select * from public.orders`), /permission denied/))
await test('anon cannot place orders', () => rejects(place(null, 'anon-key-123', kuda, [{ menu_item_id: bowl.id, qty: 1 }]), /permission denied/))
await test('anonymous accounts (no email) cannot place orders', () =>
  rejects(place(ANON_U, 'anon-key-456', kuda, [{ menu_item_id: bowl.id, qty: 1 }]), /Sign in with your email/))

console.log('\nPlacing orders')
let o1
await test('buyer places a delivery order; totals, commission and snapshots are server-computed', async () => {
  o1 = await place(BUYER, 'key-order-0001', kuda, [{ menu_item_id: bowl.id, qty: 2 }], { pay: 'ECOCASH_DIRECT' })
  eq([o1.status, o1.payment_status, o1.buyer_phone], ['PENDING', 'AWAITING_TRANSFER', '+263771234567'])
  eq([Number(o1.food_subtotal), Number(o1.delivery_fee), Number(o1.total), Number(o1.commission_amount)], [6, 0.3, 6.3, 0.6])
  eq(o1.payee_number, null, 'payee number hidden until accepted:')
  eq(/^ZE-[A-Z2-9]{4}$/.test(o1.code), true, 'order code format')
})
await test('plates are reserved', async () => eq((await item('Rice & chicken bowl')).plates_left, bowl.plates_left - 2))
await test('same idempotency key returns the same order (double tap)', async () => {
  const again = await place(BUYER, 'key-order-0001', kuda, [{ menu_item_id: bowl.id, qty: 2 }], { pay: 'ECOCASH_DIRECT' })
  eq(again.id, o1.id)
  eq((await item('Rice & chicken bowl')).plates_left, bowl.plates_left - 2, 'no double reservation:')
})
await test('client-supplied price is impossible (price comes from menu)', async () => {
  const items = await as(BUYER, `select unit_price from public.order_items where order_id = $1`, [o1.id])
  eq(Number(items[0].unit_price), 3)
})
await test('rejects more plates than are left', () =>
  rejects(place(BUYER2, 'key-too-many', kuda, [{ menu_item_id: bowl.id, qty: 99 }]), /Only \d+ plate|Invalid quantity/))
await test('rejects item from a different cook', () =>
  rejects(place(BUYER2, 'key-wrong-cook', rudo, [{ menu_item_id: bowl.id, qty: 1 }]), /no longer available/))
await test('rejects invalid phone number', () =>
  rejects(place(BUYER2, 'key-bad-phone', kuda, [{ menu_item_id: bowl.id, qty: 1 }], { phone: '12345' }), /valid Zimbabwe mobile/))
await test('rejects drop spot the cook does not serve', () =>
  rejects(place(BUYER2, 'key-bad-spot', kuda, [{ menu_item_id: bowl.id, qty: 1 }], { spot: 'nope' }), /deliver to that spot/))
await test('rejects payment method the cook does not accept', () =>
  rejects(place(BUYER2, 'key-bad-pay', rudo, [{ menu_item_id: muffin.id, qty: 1 }], { pay: 'INNBUCKS_DIRECT' }), /Payment method/))
await test('rejects when cook is closed', async () => {
  await as(COOK_RUDO, `update public.cooks set accepting_orders = false where id = $1`, [rudo])
  await rejects(place(BUYER2, 'key-closed', rudo, [{ menu_item_id: muffin.id, qty: 1 }]), /not taking orders/)
  await as(COOK_RUDO, `update public.cooks set accepting_orders = true where id = $1`, [rudo])
})
await test('buyers cannot insert or update orders directly', async () => {
  await rejects(as(BUYER, `update public.orders set status = 'DELIVERED' where id = $1`, [o1.id]), /permission denied/)
  await rejects(as(BUYER, `update public.orders set total = 0.01 where id = $1`, [o1.id]), /permission denied/)
})

console.log('\nVisibility')
await test('buyer sees only own orders', async () => {
  eq((await as(BUYER, `select count(*)::int n from public.orders`))[0].n, 1)
  eq((await as(BUYER2, `select count(*)::int n from public.orders`))[0].n, 0)
})
await test("cook sees own orders but not another cook's", async () => {
  eq((await as(COOK_KUDA, `select count(*)::int n from public.orders`))[0].n, 1)
  eq((await as(COOK_RUDO, `select count(*)::int n from public.orders`))[0].n, 0)
})
await test('admin sees everything', async () => eq((await as(ADMIN, `select count(*)::int n from public.orders`))[0].n, 1))

console.log('\nOrder lifecycle + wallet payment')
await test('buyer cannot accept their own order', () => rejects(move(BUYER, o1.id, 'ACCEPTED'), /Can't move/))
await test('other cook cannot accept it', () => rejects(move(COOK_RUDO, o1.id, 'ACCEPTED'), /Order not found|Can't move/))
await test('buyer cannot submit payment before acceptance', () =>
  rejects(as(BUYER, `select public.submit_payment_reference($1, 'MP123.456')`, [o1.id]), /only after the cook accepts/))
await test('cook accepts → EcoCash number revealed to buyer', async () => {
  const o = await move(COOK_KUDA, o1.id, 'ACCEPTED')
  eq([o.status, o.payee_number], ['ACCEPTED', '+263770000002'])
})
await test('cannot skip steps (ACCEPTED → DELIVERED)', () => rejects(move(COOK_KUDA, o1.id, 'DELIVERED'), /Can't move/))
await test('buyer submits reference → AWAITING_CONFIRMATION (not confirmed)', async () => {
  const [o] = await as(BUYER, `select * from public.submit_payment_reference($1, 'MP241202.1234.A1')`, [o1.id])
  eq(o.payment_status, 'AWAITING_CONFIRMATION')
})
await test('buyer cannot confirm their own payment', () =>
  rejects(as(BUYER, `select public.cook_confirm_payment($1, true)`, [o1.id]), /Order not found/))
await test('cook confirms receipt → CONFIRMED', async () => {
  const [o] = await as(COOK_KUDA, `select * from public.cook_confirm_payment($1, true)`, [o1.id])
  eq(o.payment_status, 'CONFIRMED')
})
await test('cook progresses PREPARING → OUT_FOR_DELIVERY → DELIVERED with timestamps', async () => {
  await move(COOK_KUDA, o1.id, 'PREPARING')
  await move(COOK_KUDA, o1.id, 'OUT_FOR_DELIVERY')
  const o = await move(COOK_KUDA, o1.id, 'DELIVERED')
  eq([o.status, !!o.accepted_at, !!o.preparing_at, !!o.dispatched_at, !!o.delivered_at, !!o.closed_at], ['DELIVERED', true, true, true, true, true])
})
await test('full status history recorded', async () => {
  const ev = await as(BUYER, `select to_status, actor_kind from public.order_events where order_id = $1 order by id`, [o1.id])
  eq(ev.map((e) => `${e.actor_kind}:${e.to_status}`), ['BUYER:PENDING', 'COOK:ACCEPTED', 'COOK:PREPARING', 'COOK:OUT_FOR_DELIVERY', 'COOK:DELIVERED'])
})
await test('buyer rates once; cook rating aggregate updates', async () => {
  const before = (await db.query(`select rating_sum, rating_count from public.cooks where id = $1`, [kuda])).rows[0]
  await as(BUYER, `select public.rate_order($1, 5, 'Lekker!')`, [o1.id])
  const after = (await db.query(`select rating_sum, rating_count from public.cooks where id = $1`, [kuda])).rows[0]
  eq([after.rating_sum - before.rating_sum, after.rating_count - before.rating_count], [5, 1])
  await rejects(as(BUYER, `select public.rate_order($1, 1)`, [o1.id]), /Already rated/)
})

console.log('\nCash, rejection, cancellation')
await test('cash pickup: delivered marks cash collected', async () => {
  const o = await place(BUYER2, 'key-cash-pickup', rudo, [{ menu_item_id: muffin.id, qty: 3 }], { fulfilment: 'PICKUP' })
  eq([o.drop_spot_name, o.drop_details, Number(o.delivery_fee)], ['Library entrance', '', 0])
  await move(COOK_RUDO, o.id, 'ACCEPTED')
  await move(COOK_RUDO, o.id, 'PREPARING')
  await move(COOK_RUDO, o.id, 'READY_FOR_PICKUP')
  const done = await move(COOK_RUDO, o.id, 'DELIVERED')
  eq(done.payment_status, 'CONFIRMED')
})
await test('reject needs a reason and releases plates', async () => {
  const before = (await item('Chocolate muffin')).plates_left
  const o = await place(BUYER2, 'key-reject-me', rudo, [{ menu_item_id: muffin.id, qty: 2 }])
  eq((await item('Chocolate muffin')).plates_left, before - 2)
  await rejects(move(COOK_RUDO, o.id, 'REJECTED'), /reason is required/)
  const r = await move(COOK_RUDO, o.id, 'REJECTED', 'Sold out')
  eq([r.status, r.payment_status], ['REJECTED', 'VOID'])
  eq((await item('Chocolate muffin')).plates_left, before)
})
await test('buyer can cancel while PENDING only', async () => {
  const o = await place(BUYER2, 'key-cancel-me', rudo, [{ menu_item_id: muffin.id, qty: 1 }])
  eq((await move(BUYER2, o.id, 'CANCELLED')).status, 'CANCELLED')
  const o2 = await place(BUYER2, 'key-cancel-late', rudo, [{ menu_item_id: muffin.id, qty: 1 }])
  await move(COOK_RUDO, o2.id, 'ACCEPTED')
  await rejects(move(BUYER2, o2.id, 'CANCELLED'), /Can't move/)
  eq((await move(ADMIN, o2.id, 'CANCELLED', 'Buyer called support')).status, 'CANCELLED')
  eq((await as(ADMIN, `select count(*)::int n from public.audit_log where action = 'order.transition'`))[0].n, 1)
})
await test('max 2 active orders per buyer', async () => {
  await place(BUYER2, 'key-active-1', rudo, [{ menu_item_id: muffin.id, qty: 1 }])
  await place(BUYER2, 'key-active-2', rudo, [{ menu_item_id: muffin.id, qty: 1 }])
  await rejects(place(BUYER2, 'key-active-3', rudo, [{ menu_item_id: muffin.id, qty: 1 }]), /active orders/)
})

console.log('\nCooks: listing guards, applications, approval')
await test('cook can edit own listing and menu', async () => {
  await as(COOK_RUDO, `update public.cooks set bio = 'Fresh daily' where id = $1`, [rudo])
  await as(COOK_RUDO, `update public.menu_items set plates_left = 40 where id = $1`, [muffin.id])
  eq((await item('Chocolate muffin')).plates_left, 40)
})
await test('cook cannot verify/approve themselves or change commission', async () => {
  await rejects(as(COOK_RUDO, `update public.cooks set is_verified = true where id = $1`, [rudo]), /permission denied|can't change/)
  await rejects(as(COOK_RUDO, `update public.cooks set commission_rate = 0 where id = $1`, [rudo]), /permission denied|can't change/)
  await rejects(as(COOK_RUDO, `update public.cooks set status = 'APPROVED' where id = $1`, [rudo]), /permission denied|can't change/)
})
await test("cook cannot edit another cook's menu", async () => {
  const rows = await as(COOK_RUDO, `update public.menu_items set price = 0.01 where id = $1 returning id`, [bowl.id])
  eq(rows.length, 0)
})
let applied
await test('new user applies → PENDING, invisible to public', async () => {
  ;[applied] = await as(APPLICANT, `select * from public.apply_as_cook('cut', 'Gogo''s Pots', 'Nyasha Moyo', '0712345678', true, 'C21001234', 'sadza, stew', 'Main gate', '0772222222', true, true)`)
  eq(applied.status, 'PENDING_APPROVAL')
  eq((await as(null, `select count(*)::int n from public.cooks where id = $1`, [applied.id]))[0].n, 0)
  eq((await as(APPLICANT, `select count(*)::int n from public.cooks where id = $1`, [applied.id]))[0].n, 1)
  await rejects(as(APPLICANT, `select public.apply_as_cook('cut','X','Y Z','0712345678',false,null,'','','',true,true)`), /already applied/)
})
await test('only admins can approve; approval is audited', async () => {
  await rejects(as(APPLICANT, `select public.admin_review_cook($1, 'APPROVED')`, [applied.id]), /Admins only/)
  const [c] = await as(ADMIN, `select * from public.admin_review_cook($1, 'APPROVED', 'Taste test passed', true)`, [applied.id])
  eq([c.status, c.is_verified, !!c.approved_at], ['APPROVED', true, true])
  eq((await as(null, `select count(*)::int n from public.cooks where id = $1`, [applied.id]))[0].n, 1)
})
await test("applicant's private data stays private", async () => {
  eq((await as(BUYER, `select count(*)::int n from public.cook_private`))[0].n, 0)
  eq((await as(APPLICANT, `select student_number from public.cook_private`))[0].student_number, 'C21001234')
})
await test('audit log is admin-only', async () => {
  eq((await as(BUYER, `select count(*)::int n from public.audit_log`))[0].n, 0)
  await rejects(as(BUYER, `select public.log_audit('x','y','z')`), /permission denied/)
})


console.log('\nRiders & live tracking')
const RIDER_U = '55555555-5555-4555-8555-555555555555'
const RIDER2_U = '66666666-6666-4666-8666-666666666666'
const BUYER3 = '77777777-7777-4777-8777-777777777777'
const BUYER4 = '88888888-8888-4888-8888-888888888888'
await db.exec(`insert into auth.users (id, is_anonymous) values ('${RIDER_U}', false), ('${RIDER2_U}', false), ('${BUYER3}', false), ('${BUYER4}', false)`)
const applyRider = (uid, name) =>
  as(uid, `select * from public.apply_as_rider('cut', $1, $2, '078 222 3333', 'BICYCLE', true, 'C22000001', '078 222 3333', true)`, [name, name + ' Moyo']).then((r) => r[0])
let rider, rider2, job
await test('anonymous accounts cannot apply as riders', () => rejects(applyRider(ANON_U, 'Anon'), /sign in/))
await test('rider applies → PENDING; cannot go online or see jobs yet', async () => {
  rider = await applyRider(RIDER_U, 'Tapiwa')
  rider2 = await applyRider(RIDER2_U, 'Nyasha')
  eq(rider.status, 'PENDING_APPROVAL')
  await rejects(as(RIDER_U, `select public.rider_set_online(true)`), /approved/)
  await rejects(as(RIDER_U, `select * from public.rider_open_jobs()`), /Riders only/)
})
await test('riders are private: buyers cannot list them', async () => {
  eq((await as(BUYER, `select count(*)::int n from public.riders`))[0].n, 0)
  eq((await as(BUYER, `select count(*)::int n from public.rider_private`))[0].n, 0)
  await rejects(as(null, `select * from public.riders`), /permission denied/)
})
await test('only admins approve riders; approval is audited', async () => {
  await rejects(as(RIDER_U, `select public.admin_review_rider($1, 'APPROVED')`, [rider.id]), /Admins only/)
  for (const r of [rider, rider2]) await as(ADMIN, `select public.admin_review_rider($1, 'APPROVED', 'ID checked', true)`, [r.id])
  eq((await db.query(`select count(*)::int n from public.audit_log where action = 'rider.review'`)).rows[0].n, 2)
  await as(RIDER_U, `select public.rider_set_online(true)`)
  await as(RIDER2_U, `select public.rider_set_online(true)`)
})
await test('cook accepts a delivery → courier defaults to the cook; no job posted', async () => {
  job = await place(BUYER3, 'key-rider-0001', kuda, [{ menu_item_id: bowl.id, qty: 1 }])
  const o = await move(COOK_KUDA, job.id, 'ACCEPTED')
  eq(o.courier, 'COOK')
  eq((await as(RIDER_U, `select count(*)::int n from public.rider_open_jobs()`))[0].n, 0)
})
await test('pickup orders cannot get a rider', async () => {
  const p = await place(BUYER4, 'key-rider-pick', kuda, [{ menu_item_id: bowl.id, qty: 1 }], { fulfilment: 'PICKUP' })
  await move(COOK_KUDA, p.id, 'ACCEPTED')
  await rejects(as(COOK_KUDA, `select public.set_courier($1, true)`, [p.id]), /Pickup/)
  await move(COOK_KUDA, p.id, 'PREPARING'); await move(COOK_KUDA, p.id, 'READY_FOR_PICKUP'); await move(COOK_KUDA, p.id, 'DELIVERED')
})
await test('cook asks for a rider → job board shows it without buyer name, phone or room', async () => {
  await rejects(as(COOK_RUDO, `select public.set_courier($1, true)`, [job.id]), /not found/)
  await as(COOK_KUDA, `select public.set_courier($1, true)`, [job.id])
  const jobs = await as(RIDER_U, `select * from public.rider_open_jobs()`)
  eq(jobs.length, 1)
  eq([jobs[0].code, Number(jobs[0].delivery_fee)], [job.code, 0.3])
  eq(['buyer_name', 'buyer_phone', 'drop_details'].some((k) => k in jobs[0]), false, 'job leaks buyer details:')
  eq((await as(RIDER_U, `select count(*)::int n from public.orders`))[0].n, 0, 'rider reads order before taking it:')
})
await test('offline riders see no jobs and cannot accept', async () => {
  await as(RIDER2_U, `select public.rider_set_online(false)`)
  eq((await as(RIDER2_U, `select count(*)::int n from public.rider_open_jobs()`))[0].n, 0)
  await rejects(as(RIDER2_U, `select public.rider_accept_job($1)`, [job.id]), /online/)
  await as(RIDER2_U, `select public.rider_set_online(true)`)
})
await test('first rider to accept wins; the second is told it is taken', async () => {
  const [o] = await as(RIDER_U, `select * from public.rider_accept_job($1)`, [job.id])
  eq([o.rider_name, o.rider_phone], ['Tapiwa', '+263782223333'])
  await rejects(as(RIDER2_U, `select public.rider_accept_job($1)`, [job.id]), /already took/)
  eq((await as(RIDER2_U, `select count(*)::int n from public.rider_open_jobs()`))[0].n, 0)
})
await test('assigned rider can now read the order; the other rider cannot', async () => {
  eq((await as(RIDER_U, `select buyer_phone from public.orders where id = $1`, [job.id]))[0].buyer_phone, '+263771234567')
  eq((await as(RIDER_U, `select count(*)::int n from public.order_items where order_id = $1`, [job.id]))[0].n, 1)
  eq((await as(RIDER2_U, `select count(*)::int n from public.orders`))[0].n, 0)
})
await test('cook cannot switch back to self-delivery once a rider took it', () =>
  rejects(as(COOK_KUDA, `select public.set_courier($1, false)`, [job.id]), /already taken/))
await test('rider cannot collect before the food is ready; cook cannot dispatch a rider order', async () => {
  await move(COOK_KUDA, job.id, 'PREPARING')
  await rejects(move(RIDER_U, job.id, 'OUT_FOR_DELIVERY'), /Can't move/)
  await rejects(move(COOK_KUDA, job.id, 'OUT_FOR_DELIVERY'), /rider is delivering/)
  await move(COOK_KUDA, job.id, 'READY_FOR_PICKUP')
})
await test('location sharing: courier only once on the way', () =>
  rejects(as(RIDER_U, `select public.share_location($1, 'COURIER', -17.36, 30.19)`, [job.id]), /on the way/))
await test('rider collects → OUT_FOR_DELIVERY, logged as RIDER', async () => {
  const o = await move(RIDER_U, job.id, 'OUT_FOR_DELIVERY')
  eq(o.status, 'OUT_FOR_DELIVERY')
  eq((await db.query(`select actor_kind from public.order_events where order_id = $1 order by id desc limit 1`, [job.id])).rows[0].actor_kind, 'RIDER')
})
await test('only the courier shares COURIER; only the buyer shares BUYER', async () => {
  await rejects(as(COOK_KUDA, `select public.share_location($1, 'COURIER', -17.36, 30.19)`, [job.id]), /Only the person delivering/)
  await rejects(as(RIDER2_U, `select public.share_location($1, 'COURIER', -17.36, 30.19)`, [job.id]), /Only the person delivering/)
  await rejects(as(BUYER, `select public.share_location($1, 'BUYER', -17.36, 30.19)`, [job.id]), /Not your order/)
  await rejects(as(RIDER_U, `select public.share_location($1, 'COURIER', 95, 30.19)`, [job.id]), /Invalid|check/)
  await as(RIDER_U, `select public.share_location($1, 'COURIER', -17.3601, 30.1902, 12)`, [job.id])
  await as(BUYER3, `select public.share_location($1, 'BUYER', -17.3650, 30.1950, 30)`, [job.id])
})
await test('clients cannot write locations directly', () =>
  rejects(as(RIDER_U, `insert into public.order_locations (order_id, party, lat, lng) values ($1, 'COURIER', 0, 0)`, [job.id]), /permission denied/))
await test('stored point is rate-limited to one per 3 s', async () => {
  await as(RIDER_U, `select public.share_location($1, 'COURIER', -17.0, 30.0)`, [job.id])
  eq(Number((await db.query(`select lat from public.order_locations where order_id = $1 and party = 'COURIER'`, [job.id])).rows[0].lat), -17.3601)
})
await test('parties read locations; strangers do not', async () => {
  eq((await as(BUYER3, `select count(*)::int n from public.order_locations`))[0].n, 2)
  eq((await as(COOK_KUDA, `select count(*)::int n from public.order_locations`))[0].n, 2)
  eq((await as(RIDER_U, `select count(*)::int n from public.order_locations`))[0].n, 2)
  eq((await as(BUYER, `select count(*)::int n from public.order_locations`))[0].n, 0)
  eq((await as(RIDER2_U, `select count(*)::int n from public.order_locations`))[0].n, 0)
})
await test('realtime channel rules: who may listen and who may send', async () => {
  const ok = (uid, topic, send) => as(uid, `select private.tracking_topic_allowed($1, $2) ok`, [topic, send]).then((r) => r[0].ok)
  const c = `order:${job.id}:courier`, b = `order:${job.id}:buyer`
  eq(await Promise.all([ok(BUYER3, c, false), ok(COOK_KUDA, c, false), ok(RIDER_U, b, false)]), [true, true, true])
  eq(await Promise.all([ok(RIDER_U, c, true), ok(BUYER3, b, true)]), [true, true])
  eq(await Promise.all([ok(BUYER3, c, true), ok(COOK_KUDA, c, true), ok(RIDER_U, b, true)]), [false, false, false])
  eq(await Promise.all([ok(BUYER, c, false), ok(RIDER2_U, c, false), ok(BUYER3, 'order:nonsense', false)]), [false, false, false])
})
await test('rider delivers → cash confirmed, locations deleted immediately', async () => {
  const o = await move(RIDER_U, job.id, 'DELIVERED')
  eq([o.status, o.payment_status], ['DELIVERED', 'CONFIRMED'])
  eq((await db.query(`select count(*)::int n from public.order_locations where order_id = $1`, [job.id])).rows[0].n, 0)
  await rejects(as(BUYER3, `select public.share_location($1, 'BUYER', -17.36, 30.19)`, [job.id]), /only on while/)
})
await test('a rider can release a job before collecting; it goes back on the board', async () => {
  const j2 = await place(BUYER3, 'key-rider-0002', kuda, [{ menu_item_id: bowl.id, qty: 1 }])
  await move(COOK_KUDA, j2.id, 'ACCEPTED')
  await as(COOK_KUDA, `select public.set_courier($1, true)`, [j2.id])
  await as(RIDER2_U, `select public.rider_accept_job($1)`, [j2.id])
  await as(RIDER2_U, `select public.rider_release_job($1, 'Puncture')`, [j2.id])
  eq((await as(RIDER_U, `select count(*)::int n from public.rider_open_jobs()`))[0].n, 1)
  const [o] = await as(COOK_KUDA, `select * from public.set_courier($1, false)`, [j2.id])
  eq([o.courier, o.rider_id], ['COOK', null])
})
await test('cook cannot hand a paid wallet order to a rider (fee already went to the cook)', async () => {
  const w = await place(BUYER4, 'key-rider-0003', kuda, [{ menu_item_id: bowl.id, qty: 1 }], { pay: 'ECOCASH_DIRECT' })
  await move(COOK_KUDA, w.id, 'ACCEPTED')
  await as(BUYER4, `select public.submit_payment_reference($1, 'MP1234.5678')`, [w.id])
  await rejects(as(COOK_KUDA, `select public.set_courier($1, true)`, [w.id]), /already paid/)
})


console.log('\nFood photos')
await test('cook sets a photo path in their own folder', async () => {
  await as(COOK_KUDA, `update public.menu_items set image_path = $1 where id = $2`, [`${kuda}/m-1.webp`, bowl.id])
  await as(COOK_KUDA, `update public.cooks set cover_path = $1 where id = $2`, [`${kuda}/cover-1.webp`, kuda])
  eq((await db.query(`select image_path from public.menu_items where id = $1`, [bowl.id])).rows[0].image_path, `${kuda}/m-1.webp`)
})
await test("cook cannot point at another kitchen's folder or escape it", async () => {
  await rejects(as(COOK_KUDA, `update public.menu_items set image_path = $1 where id = $2`, [`${rudo}/stolen.webp`, bowl.id]), /menu_items_image_in_own_folder/)
  await rejects(as(COOK_KUDA, `update public.menu_items set image_path = $1 where id = $2`, [`${kuda}/../${rudo}/x.webp`, bowl.id]), /menu_items_image_in_own_folder/)
  await rejects(as(COOK_KUDA, `update public.cooks set cover_path = $1 where id = $2`, [`${rudo}/cover.webp`, kuda]), /cooks_cover_in_own_folder/)
})
await test("cook cannot change another cook's photo", async () => {
  await as(COOK_RUDO, `update public.menu_items set image_path = null where id = $1`, [bowl.id])
  eq((await db.query(`select image_path from public.menu_items where id = $1`, [bowl.id])).rows[0].image_path, `${kuda}/m-1.webp`)
})
await test('storage folder check: only the owner of the kitchen folder', async () => {
  const ok = (uid, name) => as(uid, `select private.owns_cook_folder($1) ok`, [name]).then((r) => r[0].ok)
  eq(await Promise.all([ok(COOK_KUDA, `${kuda}/a.webp`), ok(COOK_RUDO, `${kuda}/a.webp`), ok(BUYER, `${kuda}/a.webp`), ok(COOK_KUDA, 'not-a-uuid/a.webp')]), [true, false, false, false])
})

console.log('\nLaunch ops: limits, admin tools, complaints')
const B5 = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
const B6 = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
await db.exec(`insert into auth.users (id, is_anonymous) values ('${B5}', false), ('${B6}', false)`)
const one = [{ menu_item_id: bowl.id, qty: 1 }]
const toOut = async (orderId) => {
  await move(COOK_KUDA, orderId, 'ACCEPTED')
  await move(COOK_KUDA, orderId, 'PREPARING')
  return move(COOK_KUDA, orderId, 'OUT_FOR_DELIVERY')
}
await test('a buyer can place at most 6 orders an hour (even if they cancel them)', async () => {
  for (let i = 0; i < 6; i++) {
    const o = await place(B5, `key-hourly-${i}xx`, kuda, one)
    await move(B5, o.id, 'CANCELLED')
  }
  await rejects(place(B5, 'key-hourly-7xx', kuda, one), /Too many orders/)
})
let c1
await test('buyer reports a problem on their own order; one open report per order', async () => {
  c1 = await place(B6, 'key-complain-1', kuda, one)
  const row = (await as(B6, `select * from public.file_complaint($1, 'LATE', 'Food came an hour late')`, [c1.id]))[0]
  eq(row.status, 'OPEN')
  await rejects(as(B6, `select public.file_complaint($1, 'QUALITY', 'And it was cold')`, [c1.id]), /already reported/)
})
await test("nobody can report on someone else's order or write complaints directly", async () => {
  await rejects(as(BUYER2, `select public.file_complaint($1, 'LATE', 'Not my order')`, [c1.id]), /Order not found/)
  await rejects(as(B6, `insert into public.complaints (order_id, buyer_id, category, description) values ($1, $2, 'OTHER', 'direct insert')`, [c1.id, B6]), /permission denied/)
  await rejects(as(B6, `update public.complaints set status = 'RESOLVED'`), /permission denied/)
})
await test('admin answers a complaint (reply required); the buyer sees it; it counts against the cook', async () => {
  const id = (await db.query(`select id from public.complaints where order_id = $1`, [c1.id])).rows[0].id
  await rejects(as(COOK_KUDA, `select public.admin_update_complaint($1, 'REJECTED', 'no')`, [id]), /Admins only/)
  await rejects(as(ADMIN, `select public.admin_update_complaint($1, 'RESOLVED', '')`, [id]), /reply/)
  await as(ADMIN, `select public.admin_update_complaint($1, 'RESOLVED', 'Sorry! Kuda has been warned.')`, [id])
  const mine = await as(B6, `select status, admin_response from public.complaints`)
  eq(mine, [{ status: 'RESOLVED', admin_response: 'Sorry! Kuda has been warned.' }])
  const ov = await as(ADMIN, `select upheld_complaints from public.admin_commission_overview() where cook_id = $1`, [kuda])
  eq(ov[0].upheld_complaints, 1)
})
await test('admin can close an order stuck on the way (reason required); the cook cannot cancel it', async () => {
  await toOut(c1.id)
  await rejects(move(COOK_KUDA, c1.id, 'CANCELLED', 'changed my mind'), /Can't move/)
  await rejects(move(ADMIN, c1.id, 'CANCELLED'), /reason/)
  eq((await move(ADMIN, c1.id, 'DELIVERY_FAILED', 'Cook could not find the buyer')).status, 'DELIVERY_FAILED')
})
await test('admin settles a disputed wallet payment; only admins can', async () => {
  const w = await place(B6, 'key-dispute-1', kuda, one, { pay: 'ECOCASH_DIRECT' })
  await move(COOK_KUDA, w.id, 'ACCEPTED')
  await as(B6, `select public.submit_payment_reference($1, 'MP9999.0001')`, [w.id])
  await as(COOK_KUDA, `select public.cook_confirm_payment($1, false)`, [w.id])
  await rejects(as(COOK_KUDA, `select public.admin_resolve_payment($1, 'CONFIRMED', 'trust me')`, [w.id]), /Admins only/)
  await rejects(as(ADMIN, `select public.admin_resolve_payment($1, 'CONFIRMED', '')`, [w.id]), /what you checked/)
  eq((await as(ADMIN, `select * from public.admin_resolve_payment($1, 'CONFIRMED', 'Saw the EcoCash SMS')`, [w.id]))[0].payment_status, 'CONFIRMED')
  eq((await db.query(`select count(*)::int n from public.payment_events where order_id = $1 and kind = 'ADMIN_RESOLVED'`, [w.id])).rows[0].n, 1)
  await move(ADMIN, w.id, 'CANCELLED', 'test cleanup')
})
await test('admin suspends a buyer (reason required) → they cannot order; reinstating works', async () => {
  await rejects(as(B6, `select public.admin_set_buyer_suspended($1, true, 'spam')`, [B5]), /Admins only/)
  await as(ADMIN, `select public.admin_set_buyer_suspended($1, true, 'Fake orders')`, [B6])
  await rejects(place(B6, 'key-susp-1xx', kuda, one), /suspended/)
  await as(ADMIN, `select public.admin_set_buyer_suspended($1, false, 'Talked to them')`, [B6])
  eq((await db.query(`select count(*)::int n from public.audit_log where action in ('buyer.suspend', 'buyer.reinstate')`)).rows[0].n, 2)
})

console.log('\nCommission statements')
await test("cook reads their own statement; other cooks and buyers can't", async () => {
  const st = (await as(COOK_KUDA, `select public.cook_commission_statement($1) s`, [kuda]))[0].s
  const owed = (await db.query(`select coalesce(sum(commission_amount), 0)::text v from public.orders where cook_id = $1 and status = 'DELIVERED'`, [kuda])).rows[0].v
  eq(Number(st.owed), Number(owed))
  eq(Number(st.owed) > 0, true, 'kuda has delivered orders')
  eq(st.weeks.length >= 1, true)
  await rejects(as(COOK_RUDO, `select public.cook_commission_statement($1)`, [kuda]), /Not your kitchen/)
  await rejects(as(B6, `select public.cook_commission_statement($1)`, [kuda]), /Not your kitchen/)
  await rejects(as(COOK_KUDA, `select * from public.admin_commission_overview()`), /Admins only/)
})
await test('fees unpaid more than 14 days past due → kitchen paused, orders blocked, cook cannot un-pause', async () => {
  await db.exec(`update public.orders set delivered_at = now() - interval '40 days' where cook_id = '${kuda}' and status = 'DELIVERED'`)
  await db.exec(`select private.refresh_all_commission_holds()`)
  const k = (await db.query(`select commission_hold, accepting_orders from public.cooks where id = $1`, [kuda])).rows[0]
  eq(k, { commission_hold: true, accepting_orders: false })
  const st = (await as(COOK_KUDA, `select public.cook_commission_statement($1) s`, [kuda]))[0].s
  eq(st.on_hold, true)
  eq(st.days_overdue > 14, true)
  await rejects(as(COOK_KUDA, `update public.cooks set accepting_orders = true where id = $1`, [kuda]), /paused/)
  await rejects(as(COOK_KUDA, `update public.cooks set commission_hold = false where id = $1`, [kuda]), /permission denied|can't change/)
  await db.exec(`update public.cooks set accepting_orders = true where id = '${kuda}'`) // even if switched on somehow…
  await rejects(place(B6, 'key-hold-1xxx', kuda, one), /not taking orders/)  // …ordering is still blocked
})
await test('admin records the payment (reference required) → balance cleared, pause lifted', async () => {
  const bal = (await as(ADMIN, `select balance::text b from public.admin_commission_overview() where cook_id = $1`, [kuda]))[0].b
  await rejects(as(COOK_KUDA, `select public.admin_record_commission_payment($1, $2, 'ECOCASH', 'MP1', null)`, [kuda, bal]), /Admins only/)
  await rejects(as(ADMIN, `select public.admin_record_commission_payment($1, $2, 'ECOCASH', '', null)`, [kuda, bal]), /reference/)
  const st = (await as(ADMIN, `select public.admin_record_commission_payment($1, $2, 'ECOCASH', 'MP2512.1234', 'weekly') s`, [kuda, bal]))[0].s
  eq([Number(st.balance), st.on_hold, st.days_overdue], [0, false, 0])
  eq((await as(COOK_KUDA, `select count(*)::int n from public.commission_payments`))[0].n, 1)
  eq((await as(COOK_RUDO, `select count(*)::int n from public.commission_payments`))[0].n, 0)
})

console.log('\nPush notifications')
const sub = (uid, n) => as(uid, `select public.save_push_subscription($1, $2, $3, 'test')`, [`https://push.example.com/${n}`, 'B'.repeat(87), 'a'.repeat(22)])
const notes = async (uid) => (await db.query(`select title, url, tag from public.notifications where user_id = $1 order by id`, [uid])).rows
await test('users register devices; nobody reads anyone else’s; the outbox is server-only', async () => {
  await sub(B6, 'b6')
  await sub(COOK_KUDA, 'kuda')
  await sub(ADMIN, 'admin')
  await sub(RIDER_U, 'rider')
  eq((await as(BUYER2, `select count(*)::int n from public.push_subscriptions`))[0].n, 0)
  eq((await as(B6, `select count(*)::int n from public.push_subscriptions`))[0].n, 1)
  await rejects(as(B6, `select * from public.notifications`), /permission denied/)
  await rejects(as(B6, `insert into public.push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://x.example/1', $2, $3)`, [B6, 'B'.repeat(87), 'a'.repeat(22)]), /permission denied/)
  await rejects(as(B6, `select public.save_push_subscription('http://insecure.example/1', $1, $2)`, ['B'.repeat(87), 'a'.repeat(22)]), /check constraint/)
  await rejects(as(null, `select public.save_push_subscription('https://x.example/2', $1, $2)`, ['B'.repeat(87), 'a'.repeat(22)]), /permission denied/)
})
let pn
await test('new order → the cook is alerted (not the buyer who placed it)', async () => {
  pn = await place(B6, 'key-push-0001', kuda, one)
  eq((await notes(COOK_KUDA)).map((n) => n.title), [`New order ${pn.code}`])
  eq((await notes(B6)).length, 0)
})
await test('a failed order leaves no alert behind', async () => {
  await rejects(place(B6, 'key-push-0002', kuda, [{ menu_item_id: muffin.id, qty: 1 }]), /no longer available/)
  eq((await notes(COOK_KUDA)).length, 1)
})
await test('cook accepts → buyer alerted; on the way → buyer alerted; cook never alerted for their own taps', async () => {
  await toOut(pn.id)
  eq((await notes(B6)).map((n) => n.title), ['Chef Kuda (Yr 3 Hospitality) accepted your order', 'Your food is on the way'])
  eq((await notes(COOK_KUDA)).length, 1)
  eq((await notes(B6))[0].url, `/order/${pn.id}`)
})
await test('job posted to riders → online riders on the campus are alerted', async () => {
  const j = await place(B6, 'key-push-0003', kuda, one)
  await move(COOK_KUDA, j.id, 'ACCEPTED')
  await as(COOK_KUDA, `select public.set_courier($1, true)`, [j.id])
  eq((await notes(RIDER_U)).some((n) => n.tag === `job-${j.id}`), true)
  await move(ADMIN, j.id, 'CANCELLED', 'test cleanup')
})
await test('moving a device to another account moves its alerts too', async () => {
  await sub(BUYER2, 'b6')
  eq((await as(B6, `select count(*)::int n from public.push_subscriptions`))[0].n, 0)
  eq((await as(BUYER2, `select count(*)::int n from public.push_subscriptions`))[0].n, 1)
})
await test('order not accepted for 5 min → every admin alerted, once', async () => {
  const B7 = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'
  await db.exec(`insert into auth.users (id) values ('${B7}')`)
  const stale = await place(B7, 'key-stale-0001', kuda, one)
  await db.exec(`update public.orders set created_at = now() - interval '6 minutes' where id = '${stale.id}'`)
  await db.exec(`select private.escalate_stale_orders(); select private.escalate_stale_orders();`)
  eq((await notes(ADMIN)).filter((n) => n.tag === `stale-${stale.id}`).length, 1)
})

console.log(`\n${passed} passed, ${failed} failed`)
process.exit(failed ? 1 : 0)
