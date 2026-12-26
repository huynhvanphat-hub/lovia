import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { rows, one, transaction } from './connect.js'
import { googleRoutes } from './google.js'
import { verification } from './verification.js'
import { digest } from './catalog.js'
import { HttpError, input } from '../places.js'

const derive = promisify(scrypt)
const key = () => randomBytes(32).toString('hex')
const cookie = 'lovia_auth'
const ttl = 7 * 86400000
const cookieOpts = (req) => ({ httpOnly: true, sameSite: 'lax', secure: req.secure, path: '/' })
const session = (req) => req.headers.cookie?.match(/(?:^|;\s*)lovia_auth=([a-f0-9]{64})(?:;|$)/)?.[1]
let busy = 0
async function hash(password, salt = randomBytes(16).toString('hex')) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 128)
    throw new HttpError(400, 'Mật khẩu cần có 10–128 ký tự.')
  if (busy >= 3) throw new HttpError(429, 'Vui lòng thử lại sau ít giây.')
  busy++
  try {
    const result = await derive(password, salt, 64, { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 })
    return 'scrypt-v1$' + salt + '$' + result.toString('hex')
  } finally {
    busy--
  }
}
async function verify(password, stored) {
  const actual = await hash(password, stored?.split('$')[1])
  return (
    !!stored && stored.length === actual.length && timingSafeEqual(Buffer.from(stored), Buffer.from(actual))
  )
}
export function email(value) {
  const text = input(value, 254).toLowerCase()
  const [local, domain, ...extra] = text.split('@')
  if (
    extra.length ||
    !domain?.includes('.') ||
    local.length > 64 ||
    !/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]+$/.test(local) ||
    /(^\.|\.\.|\.$)/.test(local) ||
    !domain.split('.').every((part) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(part))
  )
    throw new HttpError(400, 'Email không hợp lệ.')
  return text
}
// Only the local bootstrap script provisions an already verified administrator.
export async function createUser(pool, data, role) {
  if (role !== 'admin') throw new Error('Đăng ký tài khoản cần xác minh email.')
  const name = input(data.name, 100),
    address = email(data.email)
  const password = await hash(data.password)
  try {
    return (
      await rows(
        pool,
        'INSERT INTO users(name,email,password_hash,role,owner_key,is_verified) VALUES(?,?,?,?,?,1)',
        [name, address, password, role, key()]
      )
    ).insertId
  } catch (e) {
    if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Email này đã được đăng ký.')
    throw e
  }
}
async function issue(pool, id, req, res) {
  const token = key()
  await rows(pool, 'DELETE FROM login_sessions WHERE expires_at<=UTC_TIMESTAMP() OR token_hash=?', [
    digest(session(req) || ''),
  ])
  await rows(pool, 'INSERT INTO login_sessions VALUES(?,?,UTC_TIMESTAMP()+INTERVAL 7 DAY)', [
    digest(token),
    id,
  ])
  res.cookie(cookie, token, { ...cookieOpts(req), maxAge: ttl })
  res.json({ ok: true })
}
export function loggedIn(req, res, next) {
  if (!req.account) throw new HttpError(401, 'Vui lòng đăng nhập.')
  next()
}
export function admin(req, res, next) {
  if (req.account.role !== 'admin')
    throw new HttpError(403, 'Chỉ quản trị viên được phép thực hiện thao tác này.')
  next()
}
export function profile(req) {
  if (!req.account) return null
  const { owner_key, p_name, p_lat, p_lng, ...me } = req.account
  return { ...me, partner: p_name ? { name: p_name, default_lat: p_lat, default_lng: p_lng } : null }
}
export function httpsImage(value) {
  if (!value) return null
  const url = input(value, 2048)
  try {
    const parsed = new URL(url)
    if (parsed.protocol === 'https:' && !parsed.username && !parsed.password) return parsed.href
  } catch {}
  throw new HttpError(400, 'Hãy dùng đường dẫn ảnh HTTPS hợp lệ.')
}
export function authRoutes(api, store, json, limit, env, sendOtp, verifyGoogle) {
  const otp = verification(store, env, sendOtp)
  api.use(async (req, res, next) => {
    const token = session(req)
    if (token) {
      req.account = await one(
        store.pool,
        `SELECT u.id,u.name,u.email,u.role,u.auth_provider,u.avatar_url,u.default_lat,u.default_lng,u.partner_id,u.created_at,u.owner_key,
 p.name p_name,p.default_lat p_lat,p.default_lng p_lng FROM login_sessions s JOIN users u ON s.user_id=u.id
 LEFT JOIN users p ON p.id=u.partner_id AND p.partner_id=u.id AND p.is_active=1 AND p.is_verified=1
 WHERE s.token_hash=? AND s.expires_at>UTC_TIMESTAMP() AND u.is_active=1 AND u.is_verified=1`,
        [digest(token)]
      )
      if (!req.account) res.clearCookie(cookie, cookieOpts(req))
    }
    next()
  })
  googleRoutes(api, store, json, limit, env, { email, verify, issue, cookieOpts, verifyGoogle })
  api.post('/auth/register', limit(8), json, async (req, res) => {
    const data = req.body || {}
    const address = email(data.email)
    const name = input(data.name, 100)
    otp.configured()
    const password_hash = await hash(data.password)
    res.status(202).json(await otp.deliver(address, { name, password_hash }))
  })
  api.post('/auth/resend-otp', limit(6), json, async (req, res) => {
    const address = email(req.body?.email)
    res.status(202).json(await otp.deliver(address, null, req.body.verificationId))
  })
  api.post(
    '/auth/verify-otp',
    limit(15),
    json,
    (req, res, next) => {
      req.address = email(req.body?.email)
      next()
    },
    otp.prepare,
    otp.attempts,
    async (req, res) => {
      const id = await otp.confirm(req.pending, req.body.code)
      await issue(store.pool, id, req, res)
    }
  )
  api.post('/auth/login', limit(15), json, async (req, res) => {
    const data = req.body || {}
    const u = await one(
      store.pool,
      `SELECT id,email,password_hash,is_active,is_verified,
      GREATEST(0,TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),otp_expires_at)) AS remaining
      FROM users WHERE email=?`,
      [email(data.email)]
    )
    if (!(await verify(data.password, u?.password_hash)) || (u.is_verified && !u.is_active))
      throw new HttpError(401, 'Email hoặc mật khẩu không đúng, hoặc tài khoản đã bị khóa.')
    if (!u.is_verified) return res.status(202).json(otp.state(u))
    await issue(store.pool, u.id, req, res)
  })
  api.post('/auth/logout', async (req, res) => {
    await rows(store.pool, 'DELETE FROM login_sessions WHERE token_hash=?', [digest(session(req) || '')])
    res.clearCookie(cookie, cookieOpts(req))
    res.sendStatus(204)
  })
  api.put('/account', loggedIn, json, async (req, res) => {
    const { name, avatar_url, default_lat: lat, default_lng: lng } = req.body || {}
    if (
      !(lat === null && lng === null) &&
      !(Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180)
    )
      throw new HttpError(400, 'Nhập đủ vĩ độ và kinh độ hợp lệ.')
    await rows(store.pool, 'UPDATE users SET name=?,avatar_url=?,default_lat=?,default_lng=? WHERE id=?', [
      input(name, 100),
      httpsImage(avatar_url),
      lat,
      lng,
      req.account.id,
    ])
    res.sendStatus(204)
  })
  api.put('/account/password', loggedIn, limit(6), json, async (req, res) => {
    const u = await one(store.pool, 'SELECT password_hash FROM users WHERE id=?', [req.account.id])
    if (!(await verify(req.body?.current, u.password_hash)))
      throw new HttpError(400, 'Mật khẩu hiện tại không đúng.')
    const value = await hash(req.body.password)
    await transaction(store.pool, async (c) => {
      const updated = await rows(c, 'UPDATE users SET password_hash=? WHERE id=? AND password_hash=?', [
        value,
        req.account.id,
        u.password_hash,
      ])
      if (!updated.affectedRows) throw new HttpError(409, 'Mật khẩu đã thay đổi.')
      await rows(c, 'DELETE FROM login_sessions WHERE user_id=?', [req.account.id])
    })
    await issue(store.pool, req.account.id, req, res)
  })
  api.post('/pair/invite', loggedIn, limit(10), async (req, res) => {
    if (req.account.partner_id) throw new HttpError(409, 'Bạn đã ghép đôi.')
    const code = randomBytes(7).toString('hex').toUpperCase()
    await rows(store.pool, 'REPLACE INTO pair_invites VALUES(?,?,UTC_TIMESTAMP()+INTERVAL 10 MINUTE)', [
      req.account.id,
      digest(code),
    ])
    res.json({ code })
  })
  api.post('/pair', loggedIn, limit(12), json, async (req, res) => {
    const id = req.account.id,
      code = digest(input(req.body?.code, 24).toUpperCase())
    await transaction(store.pool, async (c) => {
      const invite = await one(
        c,
        'SELECT user_id FROM pair_invites WHERE code_hash=? AND expires_at>UTC_TIMESTAMP() FOR UPDATE',
        [code]
      )
      if (!invite || invite.user_id === id) throw new HttpError(400, 'Mã mời không hợp lệ hoặc đã hết hạn.')
      const other = invite.user_id
      const pair = await rows(
        c,
        'SELECT id FROM users WHERE id IN (?,?) AND is_active=1 AND is_verified=1 AND partner_id IS NULL ORDER BY id FOR UPDATE',
        [id, other]
      )
      if (pair.length !== 2) throw new HttpError(409, 'Một trong hai tài khoản đã ghép đôi hoặc bị khóa.')
      await rows(c, 'UPDATE users SET partner_id=IF(id=?, ?, ?) WHERE id IN (?,?)', [
        id,
        other,
        id,
        id,
        other,
      ])
      await rows(c, 'DELETE FROM pair_invites WHERE user_id IN (?,?)', [id, other])
    })
    res.sendStatus(204)
  })
  api.delete('/pair', loggedIn, async (req, res) => {
    const { id, partner_id } = req.account
    await rows(
      store.pool,
      'UPDATE users SET partner_id=NULL WHERE (id=? AND partner_id=?) OR (id=? AND partner_id=?)',
      [id, partner_id, partner_id, id]
    )
    res.sendStatus(204)
  })
}
