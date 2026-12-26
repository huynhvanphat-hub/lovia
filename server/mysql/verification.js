import { createHmac, randomInt, randomBytes, timingSafeEqual } from 'node:crypto'
import { rateLimit } from 'express-rate-limit'
import nodemailer from 'nodemailer'
import { readFileSync } from 'node:fs'
import { parseEnv } from 'node:util'
import { HttpError } from '../places.js'
import { one, rows, transaction } from './connect.js'

export function smtpTransport(env) {
  const host = env.SMTP_HOST?.trim() || 'smtp.gmail.com'
  const port = Number(env.SMTP_PORT || 465)
  const user = env.SMTP_USER?.trim()
  const pass = host === 'smtp.gmail.com' ? env.SMTP_PASS?.replace(/\s/g, '') : env.SMTP_PASS
  if (!user || !pass || !Number.isInteger(port) || port < 1 || port > 65535) return null
  return nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    requireTLS: true,
    auth: { user, pass },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
    disableFileAccess: true,
    disableUrlAccess: true,
  })
}

const subject = 'Mã xác minh tài khoản Lovia'
function otpText(code) {
  return (
    'Mã xác minh Lovia của bạn là ' +
    code +
    '. Mã có hiệu lực trong 5 phút và chỉ dùng một lần.\n\nKhông chia sẻ mã với bất kỳ ai. Nếu bạn không đăng ký Lovia, hãy bỏ qua email này.'
  )
}

export function brevoSender(env, request = fetch) {
  if (!env.BREVO_API_KEY?.trim() || !env.OTP_FROM?.trim()) return null
  return async (address, code) => {
    const response = await request('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY.trim(), 'Content-Type': 'application/json' },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        sender: { name: 'Lovia', email: env.OTP_FROM.trim() },
        to: [{ email: address }],
        subject,
        textContent: otpText(code),
      }),
    })
    if (!response.ok || !(await response.json()).messageId) throw Error('Email delivery rejected')
  }
}

export function smtpSender(env) {
  const transport = smtpTransport(env)
  if (!transport) return null
  const user = env.SMTP_USER.trim()
  return async (address, code) => {
    const result = await transport.sendMail({
      from: { name: 'Lovia', address: user },
      to: { address },
      subject,
      text: otpText(code),
    })
    if (!result.accepted?.length) throw Error('SMTP rejected delivery')
  }
}

const invalid = () => new HttpError(400, 'Mã xác minh không đúng hoặc đã hết hạn.')
const wait = () => new HttpError(429, 'Vui lòng chờ 60 giây giữa hai lần gửi mã.')
const conflict = () => new HttpError(409, 'Email này đã được đăng ký.')
const pendingSql = `SELECT id,email,password_hash,is_verified,otp_code,
  GREATEST(0, TIMESTAMPDIFF(SECOND,UTC_TIMESTAMP(),otp_expires_at)) AS remaining
  FROM users WHERE email=?`

// On the local Windows installation the server can stay open while the user fills in .env.
function currentSender(env) {
  if (env.API_ONLY === 'true' || env.BREVO_API_KEY) return brevoSender(env)
  if (env === process.env && env.LOVIA_MYSQL_BIN) {
    try {
      const file = parseEnv(readFileSync('.env', 'utf8'))
      if (file.SMTP_USER && file.SMTP_PASS) return smtpSender(file)
    } catch (err) {
      if (err.code !== 'ENOENT') throw err
    }
  }
  return smtpSender(env)
}

export function verification(store, env, sendOtp) {
  const secret = env.OTP_SECRET
  function configured() {
    if (!secret || secret.length < 32)
      throw new HttpError(503, 'Lovia chưa cấu hình gửi email xác minh. Vui lòng liên hệ quản trị viên.')
  }
  const sign = (...fields) => createHmac('sha256', secret).update(JSON.stringify(fields)).digest('hex')
  // Bind verification to the registration that chose this password, including after a resend.
  const challenge = (u) => sign('signup', u.email, u.password_hash)
  function state(u) {
    configured()
    return {
      verificationRequired: true,
      email: u.email,
      verificationId: challenge(u),
      expiresIn: Number(u.remaining || 0),
      resendIn: Math.max(0, Number(u.remaining || 0) - 240),
    }
  }
  function check(u, id) {
    if (
      !u ||
      u.is_verified ||
      typeof id !== 'string' ||
      !/^[a-f0-9]{64}$/.test(id) ||
      !timingSafeEqual(Buffer.from(challenge(u)), Buffer.from(id))
    )
      throw invalid()
  }
  async function deliver(address, registration, verificationId) {
    configured()
    const send = sendOtp ?? currentSender(env)
    if (!send)
      throw new HttpError(503, 'Lovia chưa cấu hình gửi email xác minh. Vui lòng liên hệ quản trị viên.')
    let code
    let pending
    try {
      pending = await transaction(store.pool, async (c) => {
        const previous = await one(c, pendingSql + ' FOR UPDATE', [address])
        if (registration && previous?.is_verified) throw conflict()
        if (!registration) check(previous, verificationId)
        if (previous?.remaining > 240) throw wait()
        const u = registration ? { ...registration, email: address } : previous
        let digest
        do {
          code = String(randomInt(1000000)).padStart(6, '0')
          digest = sign('otp', challenge(u), code)
        } while (digest === previous?.otp_code)
        if (previous) {
          const result = await rows(
            c,
            `UPDATE users SET name=COALESCE(?,name),password_hash=?,
            otp_code=?,otp_expires_at=UTC_TIMESTAMP()+INTERVAL 5 MINUTE
            WHERE id=? AND is_verified=0`,
            [registration?.name ?? null, u.password_hash, digest, previous.id]
          )
          if (!result.affectedRows) throw conflict()
        } else {
          await rows(
            c,
            `INSERT INTO users(name,email,password_hash,owner_key,is_active,is_verified,otp_code,otp_expires_at)
            VALUES(?,?,?,?,0,0,?,UTC_TIMESTAMP()+INTERVAL 5 MINUTE)`,
            [u.name, address, u.password_hash, randomBytes(32).toString('hex'), digest]
          )
        }
        return { ...u, otp_code: digest }
      })
    } catch (err) {
      if (err.code === 'ER_DUP_ENTRY' || err.code === 'ER_LOCK_DEADLOCK') throw wait()
      throw err
    }
    // Do not hold a MySQL connection or row lock while waiting for email delivery.
    try {
      await send(address, code)
    } catch {
      await rows(
        store.pool,
        'UPDATE users SET otp_code=NULL,otp_expires_at=NULL WHERE email=? AND is_verified=0 AND otp_code=?',
        [address, pending.otp_code]
      )
      throw new HttpError(503, 'Gửi email xác minh không thành công. Vui lòng thử lại sau.')
    }
    const current = await one(store.pool, pendingSql, [address])
    if (current?.otp_code !== pending.otp_code) throw invalid()
    return state(current)
  }
  async function prepare(req, res, next) {
    configured()
    const u = await one(store.pool, pendingSql, [req.address])
    check(u, req.body.verificationId)
    if (!u.otp_code || !u.remaining) throw invalid()
    req.pending = u
    next()
  }
  const attempts = rateLimit({
    windowMs: 300000,
    limit: 5,
    keyGenerator: (req) => req.pending.otp_code,
    message: { error: 'Đã thử quá 5 lần. Hãy yêu cầu mã mới.' },
    standardHeaders: 'draft-8',
    legacyHeaders: false,
  })
  async function confirm(u, code) {
    if (typeof code !== 'string' || !/^\d{6}$/.test(code)) throw invalid()
    const digest = sign('otp', challenge(u), code)
    // Exactly one concurrent submission can consume a still-valid code.
    const result = await rows(
      store.pool,
      `UPDATE users SET is_verified=1,is_active=1,otp_code=NULL,otp_expires_at=NULL
      WHERE id=? AND is_verified=0 AND otp_code=? AND otp_expires_at>UTC_TIMESTAMP()`,
      [u.id, digest]
    )
    if (result.affectedRows !== 1) throw invalid()
    return u.id
  }
  return { configured, state, deliver, prepare, attempts, confirm }
}
