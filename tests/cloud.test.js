import assert from 'node:assert/strict'
import { test } from 'node:test'
import { once } from 'node:events'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server/app.js'
import { databaseOptions } from '../server/mysql/connect.js'
import { brevoSender } from '../server/mysql/verification.js'
import { setupMonitor } from '../scripts/cloud-monitor.js'

const frontend = 'https://lovia.example.com'
const backend = 'https://lovia-api.example.org'

test('API requires explicit cloud configuration and verifies TLS identity', () => {
  assert.throws(() => createApp({ env: { API_ONLY: 'true' } }), /DATABASE_URL/)
  assert.throws(() => createApp({ env: { API_ONLY: 'true', DATABASE_URL: 'mysql:' } }), /FRONTEND_ORIGINS/)
  assert.throws(() => createApp({ env: { FRONTEND_ORIGINS: 'https://*.vercel.app' } }))
  const db = databaseOptions({
    DATABASE_URL: 'mysql://tenant.user:p%40ss%23%25@db.example.com:4000/lovia?ssl=false',
  })
  assert.equal(db.user, 'tenant.user')
  assert.equal(db.password, 'p@ss#%')
  assert.equal(db.host, 'db.example.com')
  assert.equal(db.port, 4000)
  assert.equal(db.database, 'lovia')
  assert.ok(db.ssl.rejectUnauthorized && db.ssl.verifyIdentity)
  assert.throws(
    () => databaseOptions({ DATABASE_URL: 'mysql://user:secret@example.org/' }),
    (e) => !String(e).includes('secret')
  )
})

test('Vercel routes the entire API through one public origin', async () => {
  const old = process.env.LOVIA_API_ORIGIN
  try {
    delete process.env.LOVIA_API_ORIGIN
    const production = await import('../vercel.ts?production')
    assert.deepEqual(production.config.rewrites, [
      { source: '/api/:path*', destination: 'https://lovia-api-j7fq.onrender.com/api/:path*' },
    ])
    process.env.LOVIA_API_ORIGIN = backend + '/'
    const { config } = await import('../vercel.ts?ok')
    assert.deepEqual(config.rewrites, [{ source: '/api/:path*', destination: backend + '/api/:path*' }])
    process.env.LOVIA_API_ORIGIN = 'http://bad.example.com'
    await assert.rejects(import('../vercel.ts?invalid'), /LOVIA_API_ORIGIN/)
  } finally {
    if (old === undefined) delete process.env.LOVIA_API_ORIGIN
    else process.env.LOVIA_API_ORIGIN = old
  }
})

test('CORS accepts only configured Lovia origins and supports credentialed preflights', async (t) => {
  const { app, close } = createApp({
    root: mkdtempSync(join(tmpdir(), 'lovia-cloud-')),
    env: { RENDER: 'true', FRONTEND_ORIGINS: frontend + ',https://lovia.example.vn/' },
  })
  const server = app.listen(0, '127.0.0.1')
  t.after(async () => {
    server.close()
    await close()
  })
  await once(server, 'listening')
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  const preflight = await fetch(base + '/auth/login', {
    method: 'OPTIONS',
    headers: { origin: frontend, 'Access-Control-Request-Method': 'POST' },
  })
  assert.equal(preflight.status, 204)
  assert.equal(preflight.headers.get('access-control-allow-origin'), frontend)
  assert.equal(preflight.headers.get('access-control-allow-credentials'), 'true')
  assert.match(preflight.headers.get('access-control-allow-methods'), /POST/)
  for (const origin of [frontend + '.evil.com', 'null', 'http://lovia.example.com']) {
    const result = await fetch(base + '/health', { headers: { origin } })
    assert.equal(result.status, 403)
    assert.equal(result.headers.has('access-control-allow-origin'), false)
  }
  const me = await fetch(base + '/me', {
    headers: { origin: 'https://lovia.example.vn', 'x-forwarded-proto': 'https' },
  })
  assert.equal(me.status, 200)
  assert.match(me.headers.get('set-cookie'), /Secure/)
  assert.match(me.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await (await fetch(base + '/health')).json(), { ok: true })
})

test('public seed excludes accounts and unapproved place metadata', () => {
  const places = JSON.parse(readFileSync(new URL('../server/mysql/places.json', import.meta.url)))
  assert.ok(places.length > 0)
  assert.equal(new Set(places.map((p) => p.id)).size, places.length)
  for (const p of places) {
    assert.deepEqual(Object.keys(p).sort(), [
      'address',
      'alias',
      'category',
      'gmap_url',
      'id',
      'lat',
      'lng',
      'name',
      'name_no_accent',
      'tiktok_url',
      'website',
    ])
    assert.ok(p.name && p.address && Number.isFinite(p.lat) && Number.isFinite(p.lng))
  }
})

test('OTP goes to the intended email via HTTPS only when configured', async () => {
  assert.equal(brevoSender({}), null)
  const env = { BREVO_API_KEY: 'test', OTP_FROM: 'from@example.com' }
  const send = brevoSender(env, async (url, init) => {
    assert.equal(url, 'https://api.brevo.com/v3/smtp/email')
    const body = JSON.parse(init.body)
    assert.equal(body.to[0].email, 'to@example.com')
    assert.match(body.textContent, /123456/)
    assert.equal(init.headers['api-key'], 'test')
    return Response.json({ messageId: 'ok' }, { status: 201 })
  })
  await send('to@example.com', '123456')
  await assert.rejects(
    brevoSender(env, async () => new Response('', { status: 401 }))('to@example.com', '123456')
  )
})

test('monitor probes the API and reuses its own ten-minute job', async () => {
  const env = { LOVIA_API_ORIGIN: backend, CRONJOB_API_KEY: 'private' }
  let job
  const calls = []
  async function request(url, opts) {
    if (url === backend + '/api/health') {
      assert.equal(opts.headers, undefined)
      return Response.json({ ok: true })
    }
    assert.equal(new URL(url).hostname, 'api.cron-job.org')
    assert.equal(opts.headers.Authorization, 'Bearer private')
    calls.push(opts.method)
    if (opts.method === 'GET') return Response.json({ jobs: job ? [job] : [] })
    if (opts.method === 'PATCH') assert.ok(url.endsWith('/jobs/42'))
    job = { ...JSON.parse(opts.body).job, jobId: 42 }
    return Response.json({ jobId: 42 })
  }
  assert.equal(await setupMonitor(env, request), 42)
  assert.equal(await setupMonitor(env, request), 42)
  assert.deepEqual(calls, ['GET', 'PUT', 'GET', 'PATCH'])
  assert.equal(job.url, backend + '/api/health')
  assert.deepEqual(job.schedule.minutes, [0, 10, 20, 30, 40, 50])
  await assert.rejects(setupMonitor(env, async () => Response.json({ ok: false })))
})
