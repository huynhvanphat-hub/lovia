import { OAuth2Client } from 'google-auth-library'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { HttpError } from '../places.js'
import { one, rows, transaction } from './connect.js'

const client = new OAuth2Client()
const random = () => randomBytes(32).toString('hex')
const cookie = 'lovia_google'
const lifetime = 10 * 60 * 1000
const invalid = () => new HttpError(401, 'Không xác minh được tài khoản Google. Hãy thử lại.')
const expired = () => new HttpError(401, 'Phiên đăng nhập Google đã hết hạn. Hãy tải lại trang.')
const conflict = () => new HttpError(409, 'Địa chỉ email đã liên kết với một tài khoản khác.')
const locked = () => new HttpError(403, 'Tài khoản Lovia đã bị khóa.')

function clientId(env) {
  let value = env.GOOGLE_CLIENT_ID
  if (env === process.env && env.LOVIA_MYSQL_BIN) {
    try {
      value = parseEnv(readFileSync('.env', 'utf8')).GOOGLE_CLIENT_ID ?? value
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  value = value?.trim()
  return /^\d+-[\w-]+\.apps\.googleusercontent\.com$/.test(value) ? value : null
}

async function verifyIdToken(credential, audience) {
  const ticket = await client.verifyIdToken({ idToken: credential, audience })
  return ticket.getPayload()
}

async function identity(credential, flow, verifyGoogle, email) {
  if (typeof credential !== 'string' || !credential || credential.length > 5500) throw invalid()
  let payload
  try {
    payload = await verifyGoogle(credential, flow.clientId)
  } catch {
    throw invalid()
  }
  if (
    !payload ||
    !['accounts.google.com', 'https://accounts.google.com'].includes(payload.iss) ||
    payload.aud !== flow.clientId ||
    !Number.isFinite(payload.exp) ||
    payload.exp * 1000 <= Date.now() ||
    payload.nonce !== flow.nonce ||
    payload.email_verified !== true ||
    typeof payload.sub !== 'string' ||
    !/^[\x21-\x7e]{1,255}$/.test(payload.sub)
  )
    throw invalid()
  const address = email(payload.email)
  if (!address.endsWith('@gmail.com') && !(typeof payload.hd === 'string' && payload.hd.trim())) {
    throw new HttpError(
      403,
      'Hãy dùng Gmail hoặc tài khoản Google Workspace. Với email khác, hãy đăng ký bằng mật khẩu.'
    )
  }
  let picture = null
  if (
    typeof payload.picture === 'string' &&
    payload.picture.length <= 2048 &&
    URL.canParse(payload.picture)
  ) {
    const url = new URL(payload.picture)
    if (
      url.protocol === 'https:' &&
      url.hostname.endsWith('.googleusercontent.com') &&
      !url.username &&
      !url.password
    )
      picture = url.href
  }
  const name = typeof payload.name === 'string' ? payload.name.trim() : ''
  return {
    sub: payload.sub,
    email: address,
    name: Array.from(name || address.split('@')[0])
      .slice(0, 100)
      .join(''),
    picture,
  }
}

async function resolveAccount(pool, google) {
  return transaction(pool, async (c) => {
    const linked = await one(c, 'SELECT id,is_active,is_verified FROM users WHERE google_id=? FOR UPDATE', [
      google.sub,
    ])
    if (linked) {
      if (!linked.is_active || !linked.is_verified) throw locked()
      return { id: linked.id }
    }
    const user = await one(
      c,
      'SELECT id,role,google_id,is_active,is_verified FROM users WHERE email=? FOR UPDATE',
      [google.email]
    )
    if (user) {
      if (user.google_id) throw conflict()
      if (user.is_verified) {
        if (!user.is_active) throw locked()
        return { link: user.id }
      }
      // An unfinished OTP registration must never leave a stranger's password on a new Google account.
      if (user.role !== 'user' || user.is_active) throw conflict()
      await rows(
        c,
        `UPDATE users SET name=?,google_id=?,avatar_url=?,password_hash=NULL,
        otp_code=NULL,otp_expires_at=NULL,is_verified=1,is_active=1 WHERE id=?`,
        [google.name, google.sub, google.picture, user.id]
      )
      return { id: user.id }
    }
    const result = await rows(
      c,
      `INSERT INTO users(name,email,google_id,avatar_url,owner_key,is_verified,is_active)
      VALUES(?,?,?,?,?,1,1)`,
      [google.name, google.email, google.sub, google.picture, random()]
    )
    return { id: result.insertId }
  })
}

export function googleRoutes(
  api,
  store,
  json,
  limit,
  env,
  { email, verify, issue, cookieOpts, verifyGoogle = verifyIdToken }
) {
  // Lovia runs a single server process. Keep short-lived challenges out of localStorage and the database.
  const flows = new Map()
  const readKey = (req) => req.headers.cookie?.match(/(?:^|;\s*)lovia_google=([a-f0-9]{64})(?:;|$)/)?.[1]
  function lookup(req) {
    const flow = flows.get(readKey(req))
    if (!flow || flow.expires <= Date.now() || flow.clientId !== clientId(env)) throw expired()
    return flow
  }
  async function finish(flow, id, req, res) {
    flows.delete(readKey(req))
    clearTimeout(flow.timer)
    res.clearCookie(cookie, cookieOpts(req))
    await issue(store.pool, id, req, res)
  }
  api.get('/auth/google/config', limit(40), (req, res) => {
    const id = clientId(env)
    if (!id) return res.json({ enabled: false })
    const old = flows.get(readKey(req))
    if (old && old.clientId === id && old.expires > Date.now() + 60000) {
      return res.json({ enabled: true, clientId: id, nonce: old.nonce })
    }
    if (flows.size >= 10000) throw new HttpError(503, 'Vui lòng thử đăng nhập lại sau.')
    const key = random()
    const flow = { clientId: id, nonce: random(), expires: Date.now() + lifetime }
    flow.timer = setTimeout(() => flows.delete(key), lifetime)
    flow.timer.unref()
    flows.set(key, flow)
    res.cookie(cookie, key, { ...cookieOpts(req), maxAge: lifetime })
    res.json({ enabled: true, clientId: id, nonce: flow.nonce })
  })
  api.post('/auth/google', limit(15), json, async (req, res) => {
    if (req.account) throw new HttpError(409, 'Bạn đã đăng nhập Lovia.')
    const flow = lookup(req)
    if (flow.busy) throw new HttpError(409, 'Đang xử lý đăng nhập Google.')
    flow.busy = true
    try {
      const google = await identity(req.body?.credential, flow, verifyGoogle, email)
      flow.pending = null
      const account = await resolveAccount(store.pool, google)
      if (account.link) {
        const linkId = random()
        flow.pending = { id: account.link, sub: google.sub, email: google.email, linkId }
        return res.status(202).json({ linkRequired: true, email: google.email, linkId })
      }
      await finish(flow, account.id, req, res)
    } catch (err) {
      if (['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK'].includes(err.code)) throw conflict()
      throw err
    } finally {
      flow.busy = false
    }
  })
  api.post('/auth/google/link', limit(6), json, async (req, res) => {
    const flow = lookup(req)
    const pending = flow.pending
    if (req.account || flow.busy || !pending || req.body?.linkId !== pending.linkId) throw expired()
    flow.busy = true
    try {
      const user = await one(store.pool, 'SELECT password_hash FROM users WHERE id=?', [pending.id])
      if (!(await verify(req.body.password, user?.password_hash)))
        throw new HttpError(401, 'Mật khẩu Lovia chưa đúng.')
      const result = await rows(
        store.pool,
        `UPDATE users SET google_id=? WHERE id=? AND email=? AND password_hash=?
        AND is_active=1 AND is_verified=1 AND google_id IS NULL`,
        [pending.sub, pending.id, pending.email, user.password_hash]
      )
      if (!result.affectedRows) throw conflict()
      await finish(flow, pending.id, req, res)
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY') throw conflict()
      throw err
    } finally {
      flow.busy = false
    }
  })
}
