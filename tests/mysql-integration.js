import assert from 'node:assert/strict'
import { randomBytes } from 'node:crypto'
import { mkdtempSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { once } from 'node:events'
import sharp from 'sharp'
import { createApp } from '../server/app.js'
import { createUser } from '../server/mysql/auth.js'
import { connect, one } from '../server/mysql/connect.js'
import { publishWeek } from '../server/mysql/catalog.js'
import { importTemplateVisibility } from '../server/mysql/store.js'
import { edition } from '../server/capcut.js'

assert.ok(!process.env.DATABASE_URL, 'Không chạy kiểm thử trên database đám mây.')
assert.match(process.env.MYSQL_DATABASE || '', /^lovia_qa(_[a-z0-9]+)?$/)
const root = mkdtempSync(join(tmpdir(), 'lovia-mysql-'))
const googleClientId = '123456-test.apps.googleusercontent.com'
const tokens = new Map()
const inbox = new Map()
let smtpDown = false
const { app, ready, close } = createApp({
  root,
  verifyGoogle: async (token, audience) => {
    assert.equal(audience, googleClientId)
    if (!tokens.has(token)) throw Error('Unknown test credential')
    return tokens.get(token)
  },
  env: {
    ...process.env,
    GOOGLE_CLIENT_ID: googleClientId,
    GEOAPIFY_API_KEY: 'test',
    OTP_SECRET: randomBytes(32).toString('hex'),
  },
  sendOtp: async (email, code) => {
    if (smtpDown) throw Error('SMTP failure')
    assert.match(code, /^\d{6}$/)
    inbox.set(email, code)
  },
  request: async (url) => {
    if (String(url).startsWith('https://vt.tiktok.com/Z'))
      return new Response('<meta property="og:image" content="https://p16.tiktokcdn.com/qa.jpg">')
    if (url === 'https://p16.tiktokcdn.com/qa.jpg') {
      const bytes = await sharp({ create: { width: 40, height: 60, channels: 3, background: '#742fff' } })
        .jpeg()
        .toBuffer()
      return new Response(bytes, { headers: { 'content-type': 'image/jpeg' } })
    }
    throw Error('Unexpected network')
  },
})
await ready
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port + '/api'
const db = await connect()
const suffix = randomBytes(5).toString('hex')
const password = randomBytes(14).toString('hex')
const account = (name) => ({ name, email: name + suffix + '@lovia.test', password })
function client() {
  const jar = new Map()
  return async (path, method = 'GET', data, expected = 200) => {
    const r = await fetch(base + path, {
      method,
      headers: { cookie: [...jar.values()].join('; '), 'content-type': 'application/json' },
      body: JSON.stringify(data),
    })
    for (const c of r.headers.getSetCookie()) jar.set(c.split('=')[0], c.split(';')[0])
    const body = r.status === 204 ? null : await r.json()
    assert.equal(r.status, expected, method + ' ' + path + ' ' + (body?.error || ''))
    return body
  }
}
try {
  const admin = client(),
    a = client(),
    b = client()
  await admin('/admin/users', 'GET', undefined, 401)
  const adminId = await createUser(db, account('owner'), 'admin')
  await admin('/auth/login', 'POST', account('owner'))
  const alice = account('alice')
  const bob = account('bob')
  await a('/auth/register', 'POST', { ...alice, email: 'bad..mail@gmail.com' }, 400)
  assert.equal(inbox.size, 0)
  smtpDown = true
  await a('/auth/register', 'POST', alice, 503)
  assert.deepEqual(
    await one(db, 'SELECT is_verified,is_active,otp_code FROM users WHERE email=?', [alice.email]),
    { is_verified: 0, is_active: 0, otp_code: null }
  )
  smtpDown = false
  const pending = await a('/auth/register', 'POST', { ...alice, role: 'admin' }, 202)
  const otp = inbox.get(alice.email)
  assert.ok(
    pending.verificationRequired && !pending.code && pending.expiresIn <= 300 && pending.expiresIn >= 290
  )
  const row = await one(db, 'SELECT id,otp_code, is_verified, is_active FROM users WHERE email=?', [
    alice.email,
  ])
  assert.match(row.otp_code, /^[0-9a-f]{64}$/)
  assert.notEqual(row.otp_code, otp)
  assert.equal(row.is_verified + row.is_active, 0)
  assert.equal((await a('/me')).user, null)
  await admin('/admin/users/' + row.id, 'PATCH', { role: 'admin', is_active: true }, 409)
  const resume = await a('/auth/login', 'POST', alice, 202)
  assert.equal(resume.verificationId, pending.verificationId)
  assert.equal((await a('/me')).user, null)
  const verify = (p, code, status = 200) =>
    a('/auth/verify-otp', 'POST', { email: p.email, verificationId: p.verificationId, code }, status)
  await a('/auth/resend-otp', 'POST', pending, 429)
  await verify(pending, 'bad', 400)
  for (let n = 0; n < 4; n++) await verify(pending, otp === '000000' ? '000001' : '000000', 400)
  await verify(pending, otp, 429)
  await db.execute('UPDATE users SET otp_expires_at=UTC_TIMESTAMP() WHERE id=?', [row.id])
  await verify(pending, otp, 400)
  const newer = await a('/auth/resend-otp', 'POST', pending, 202)
  const newCode = inbox.get(alice.email)
  assert.notEqual(newCode, otp)
  await verify(newer, otp, 400)
  await verify(newer, newCode)
  await verify(newer, newCode, 400)
  await a('/auth/register', 'POST', alice, 409)
  assert.deepEqual(
    await one(db, 'SELECT is_verified,is_active,otp_code,otp_expires_at FROM users WHERE id=?', [row.id]),
    { is_verified: 1, is_active: 1, otp_code: null, otp_expires_at: null }
  )
  const bp = await b('/auth/register', 'POST', bob, 202)
  const requests = await Promise.all(
    [0, 1].map(() =>
      fetch(base + '/auth/verify-otp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ...bp, code: inbox.get(bob.email) }),
      })
    )
  )
  assert.deepEqual(requests.map((r) => r.status).sort(), [200, 400])
  assert.equal(
    requests.filter((r) => r.headers.getSetCookie().some((c) => c.startsWith('lovia_auth='))).length,
    1
  )
  await b('/auth/login', 'POST', bob)
  console.log('OTP delivery, activation, cooldown, expiry, resend and replay OK')
  const me = (await a('/me')).user
  assert.equal(me.role, 'user')
  assert.ok(!me.password_hash && !me.owner_key)
  assert.ok(
    (await one(db, 'SELECT password_hash FROM users WHERE id=?', [me.id])).password_hash.startsWith(
      'scrypt-v1$'
    )
  )
  await a('/admin/templates', 'GET', undefined, 403)
  await a('/account', 'PUT', { name: 'An', default_lat: -91, default_lng: 105 }, 400)
  await a('/account', 'PUT', { name: 'An', default_lat: 10.721, default_lng: 106.18 }, 204)
  await b('/account', 'PUT', { name: 'Bình', default_lat: 10.81, default_lng: 106.59 }, 204)
  const { code } = await a('/pair/invite', 'POST')
  await b('/pair', 'POST', { code }, 204)
  assert.equal((await a('/me')).user.partner.default_lat, 10.81)
  assert.equal((await b('/me')).user.partner_id, me.id)
  await b('/pair', 'POST', { code }, 400)
  await a('/pair', 'DELETE', undefined, 204)
  assert.equal((await b('/me')).user.partner, null)
  console.log('accounts, roles, locations and pairing OK')
  const t = {
    title: 'Tình yêu ' + suffix,
    tags: 'happy,cặp đôi',
    music_name: 'Mưa',
    url: 'https://www.capcut.com/t/Z' + suffix + '/',
    badge: 'Mới',
    preview_url: '/covers/sunset.webp',
    photo_count: 3,
    duration: 10,
  }
  const { id } = await admin('/admin/templates', 'POST', t, 201)
  const editPath = '/admin/templates/' + id
  const segment = { music_start: 1.25, music_end: 4.75 }
  const card = async () => (await a('/templates')).weekly.items.find((item) => item.id === id)
  assert.equal((await card()).music_start, 0)
  assert.equal((await card()).music_end, null)
  await client()(editPath, 'PATCH', segment, 401)
  await a(editPath, 'PATCH', segment, 403)
  for (const music_start of [-1, '2', true, 4.75, 10])
    await admin(editPath, 'PATCH', { ...segment, music_start }, 400)
  const revision = (await a('/templates')).revision
  const update = a('/templates/revision?since=' + revision)
  await admin(editPath, 'PUT', { ...t, ...segment }, 204)
  assert.notEqual((await update).revision, revision)
  assert.equal((await card()).music_start, 1.25)
  assert.equal((await card()).music_end, 4.75)
  await admin(editPath, 'PATCH', { music_end: null }, 204)
  assert.equal((await card()).music_start, 1.25)
  assert.equal((await card()).music_end, null)
  assert.ok((await a('/templates')).weekly.items.some((item) => item.id === id))
  await a('/favorites/' + id, 'PUT', undefined, 204)
  await admin('/admin/templates/' + id, 'PUT', { ...t, title: 'Cà phê ' + suffix }, 204)
  assert.equal((await a('/template-search?q=ca+phe+' + suffix)).capcut[0].id, id)
  await admin('/admin/templates/' + id, 'PATCH', { is_active: false }, 204)
  assert.ok(!(await a('/templates')).weekly.items.some((item) => item.id === id))
  assert.ok(!(await a('/me')).favorites.includes(id))
  assert.equal((await a('/template-search?q=' + suffix)).capcut.length, 0)
  await admin('/admin/templates/' + id, 'PATCH', { is_active: true }, 204)
  assert.ok((await a('/me')).favorites.includes(id))
  await publishWeek(db, edition())
  const moderatedId = 'cc_7691608778327723285'
  if (edition().items.some((item) => item.id === moderatedId)) {
    await db.execute('DELETE FROM migrations WHERE name=?', ['visibility-' + moderatedId + '-v1'])
    await importTemplateVisibility(db)
    await publishWeek(db, edition())
    const visible = async () => (await a('/templates')).weekly.items.some((item) => item.id === moderatedId)
    assert.equal(await visible(), false)
    await admin('/admin/templates/' + moderatedId, 'PATCH', { is_active: true }, 204)
    await importTemplateVisibility(db)
    assert.equal(await visible(), true)
  }
  const shared = {
    query: 'biển ' + suffix,
    url: 'https://vt.tiktok.com/Z' + suffix + '/',
    media_url: 'https://media.example.com/demo.m4a?rev=1',
  }
  await a('/template-links', 'POST', { ...shared, media_url: 'javascript:alert(1)' }, 400)
  await a('/template-links', 'POST', { ...shared, media_url: 'https://media.example.com/file.html' }, 400)
  await a('/template-links', 'POST', shared, 201)
  await b('/template-links', 'POST', shared)
  assert.equal((await b('/template-search?q=bien+' + suffix)).shared.length, 1)
  const inStore = async () => (await b('/template-links')).filter((r) => r.url === shared.url)
  const thumbnail = (await inStore())[0].thumbnail_url
  assert.match(thumbnail, /^\/api\/template-covers\/[a-f0-9]{64}\.webp$/)
  const photo = await fetch(new URL(thumbnail, base))
  assert.equal(photo.headers.get('content-type'), 'image/webp')
  assert.equal((await sharp(await photo.arrayBuffer()).metadata()).width, 40)
  assert.deepEqual(await inStore(), [
    {
      source: 'TikTok',
      url: shared.url,
      media_url: shared.media_url,
      label: shared.query,
      thumbnail_url: thumbnail,
    },
  ])
  await b(
    '/template-links',
    'POST',
    { ...shared, media_url: 'https://media.example.com/different.mp4' },
    409
  )
  await b('/admin/pending', 'GET', undefined, 403)
  const queued = (await admin('/admin/pending')).find((r) => r.tiktok_url === shared.url)
  assert.equal(queued.media_url, shared.media_url)
  assert(!(await admin('/admin/templates')).some((r) => r.id === queued.id))
  const official = async () => (await b('/templates')).weekly.items.find((r) => r.id === queued.id)
  assert.equal(await official(), undefined)
  const approval = '/admin/pending/' + queued.id + '/approve'
  const draft = {
    ...t,
    url: shared.url,
    title: 'Mẫu biển ' + suffix,
    media_url: shared.media_url,
    music_start: 30,
    music_end: 60,
  }
  await client()(approval, 'POST', draft, 401)
  await b(approval, 'POST', draft, 403)
  await admin(approval, 'POST', { ...draft, music_end: 20 }, 400)
  await admin(approval, 'POST', { ...draft, url: t.url }, 400)
  assert.equal(await official(), undefined)
  await admin(approval, 'POST', draft, 204)
  await admin(approval, 'POST', draft, 409)
  assert(!(await admin('/admin/pending')).some((r) => r.id === queued.id))
  const promoted = await official()
  assert.equal(promoted.name, draft.title)
  assert.equal(promoted.audio_url, shared.media_url)
  assert.equal(promoted.music_start, 30)
  assert.equal(promoted.music_end, 60)
  assert.equal((await inStore())[0].thumbnail_url, thumbnail)
  assert.equal((await inStore()).length, 1)
  assert.equal((await b('/template-search?q=bien+' + suffix)).shared.length, 0)
  await admin('/admin/templates/' + queued.id, 'PATCH', { is_active: false }, 204)
  assert.equal((await inStore()).length, 0)
  assert.equal(await official(), undefined)
  console.log('weekly publish, admin CRUD and user-submitted links OK')
  const p = {
    name: 'Quán Gió ' + suffix,
    address: 'Đường A, Quận 5',
    location: { latitude: 10.72, longitude: 106.64 },
  }
  const saved = await a('/places/save', 'POST', p)
  const path = '/places/' + saved.id
  assert.ok((await admin('/admin/places')).some((t) => t.id === saved.id && t.status === 'pending'))
  await a('/admin' + path, 'PATCH', {}, 403)
  await admin('/admin' + path, 'PATCH', {}, 204)
  assert.equal((await b('/places?q=quan+gio+' + suffix))[0].id, saved.id)
  await a(path + '/review', 'PUT', { rating: 4, text: 'Đẹp' })
  assert.equal((await b(path)).rating, 4)
  await admin('/admin' + path, 'DELETE', undefined, 204)
  assert.ok(!(await admin('/admin/places')).some((t) => t.id === saved.id))
  await admin('/admin/users/' + adminId, 'PATCH', { is_active: false, role: 'user' }, 400)
  await admin('/admin/users/' + me.id, 'PATCH', { is_active: false, role: 'user' }, 204)
  assert.equal((await a('/me')).user, null)
  await a('/auth/login', 'POST', account('alice'), 401)
  await admin('/admin/users/' + me.id, 'PATCH', { is_active: true, role: 'user' }, 204)
  await a('/auth/login', 'POST', account('alice'))
  assert.ok((await a('/me')).favorites.includes(id))
  await a('/account/password', 'PUT', { current: password, password: password + 'a' })
  await a('/auth/logout', 'POST', {}, 204)
  await a('/auth/login', 'POST', account('alice'), 401)
  await a('/auth/login', 'POST', { ...account('alice'), password: password + 'a' })
  console.log('moderation, ratings, locking and password rotation OK')
  const google = client()
  const googleLogin = '/auth/google'
  const config = () => google(googleLogin + '/config')
  const sendGoogle = (credential, status = 200) => google(googleLogin, 'POST', { credential }, status)
  const begin = async (sub, address, extra = {}) => {
    const { nonce, clientId } = await config()
    assert.equal(clientId, googleClientId)
    const params = {
      nonce,
      sub,
      email: address,
      email_verified: true,
      aud: clientId,
      iss: 'https://accounts.google.com',
      exp: Math.floor(Date.now() / 1000) + 300,
      name: 'Google QA',
      picture: 'https://lh3.googleusercontent.com/test',
      ...extra,
    }
    tokens.set('test', params)
    return params
  }
  const sub = 'test' + suffix
  const address = 'lovia' + suffix + '@gmail.com'
  const claims = await begin(sub, address)
  await sendGoogle('bad', 401)
  for (const patch of [
    { nonce: 'foreign' },
    { exp: 1 },
    { aud: 'foreign' },
    { iss: 'unknown' },
    { email_verified: false },
  ]) {
    tokens.set('test', { ...claims, ...patch })
    await sendGoogle('test', 401)
  }
  assert.equal((await google('/me')).user, null)
  tokens.set('test', claims)
  await sendGoogle('test')
  const user = (await google('/me')).user
  assert.equal(user.email, address)
  assert.equal(user.role, 'user')
  assert.equal(user.auth_provider, 'google')
  assert.equal(user.avatar_url, claims.picture)
  assert.equal(user.google_id, undefined)
  assert.equal((await one(db, 'SELECT password_hash FROM users WHERE id=?', [user.id])).password_hash, null)
  assert.ok(!inbox.has(address))
  const logout = () => google('/auth/logout', 'POST', {}, 204)
  await logout()
  await sendGoogle('test', 401)
  await begin(sub, address)
  await sendGoogle('test')
  assert.equal((await google('/me')).user.id, user.id)
  await logout()
  await admin('/admin/users/' + user.id, 'PATCH', { role: 'user', is_active: false }, 204)
  await begin(sub, address)
  await sendGoogle('test', 403)
  await begin('existing' + suffix, alice.email, { hd: 'lovia.test' })
  const link = await sendGoogle('test', 202)
  assert.equal(link.linkRequired, true)
  assert.equal((await google('/me')).user, null)
  await google('/auth/google/link', 'POST', { linkId: link.linkId, password }, 401)
  await google('/auth/google/link', 'POST', { linkId: link.linkId, password: password + 'a' })
  const linked = (await google('/me')).user
  assert.equal(linked.id, me.id)
  assert.equal(linked.auth_provider, 'both')
  assert.ok((await google('/me')).favorites.includes(id))
  await logout()
  await begin('other' + suffix, alice.email, { hd: 'lovia.test' })
  await sendGoogle('test', 409)
  const incomplete = account('pending')
  const signup = await google('/auth/register', 'POST', incomplete, 202)
  await begin('pending' + suffix, incomplete.email, { hd: 'lovia.test' })
  await sendGoogle('test')
  assert.equal((await google('/me')).user.auth_provider, 'google')
  await logout()
  await google('/auth/login', 'POST', incomplete, 401)
  await google('/auth/verify-otp', 'POST', { ...signup, code: inbox.get(incomplete.email) }, 400)
  console.log('Google sign-in, nonce, validation, disabled users, linking and abandoned signups OK')
} finally {
  server.close()
  await close()
  await db.end()
}
