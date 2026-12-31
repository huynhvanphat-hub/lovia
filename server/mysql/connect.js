import mysql from 'mysql2/promise'
import { spawn } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

// TiDB's General tab emits mysql://prefix.user:<PASSWORD>@host:4000/db.
// Separate the password before URL parsing so literal #, / and ? cannot change the destination.
function parseConnection(raw, tidbPassword) {
  const tidb = /^(mysql:\/\/[a-z0-9_.-]+:)(.+)(@(?:[a-z0-9-]+\.)+tidbcloud\.com:4000\/[a-z0-9_-]+)$/i.exec(
    raw
  )
  if (!tidb) {
    const url = new URL(raw)
    return { url, password: decodeURIComponent(url.password) }
  }
  const [, prefix, value, destination] = tidb
  const url = new URL(prefix + destination)
  if (/^(<password>|%3cpassword%3e)$/i.test(value) && tidbPassword) {
    return { url, password: tidbPassword }
  }
  // Preserve an already encoded password. If it contains raw URL delimiters or
  // a literal, unescaped percent sign, treat the pasted password as plain text.
  const literal = /[#?/@]|%(?![0-9a-f]{2})/i.test(value)
  return { url, password: literal ? value : decodeURIComponent(value) }
}

export function databaseOptions(env) {
  const ca = env.MYSQL_CA ? readFileSync(env.MYSQL_CA) : undefined
  const tls = { ca, rejectUnauthorized: true, verifyIdentity: true, minVersion: 'TLSv1.2' }
  if (env.DATABASE_URL) {
    try {
      // Render values sometimes include the key or enclosing quotes copied from .env.
      const raw = env.DATABASE_URL.trim()
        .replace(/^DATABASE_URL\s*=\s*/, '')
        .replace(/^(['"])(.*)\1$/, '$2')
      if (/[\r\n]/.test(raw)) throw Error()
      const { url, password } = parseConnection(raw, env.TIDB_PASSWORD)
      if (/^<password>$/i.test(password)) {
        throw Object.assign(Error('DATABASE_URL còn chứa <PASSWORD>.'), { code: 'DB_PASSWORD_PLACEHOLDER' })
      }
      const database = decodeURIComponent(url.pathname.slice(1))
      if (
        url.protocol !== 'mysql:' ||
        !url.hostname ||
        !url.username ||
        !password ||
        !database ||
        database.includes('/') ||
        url.hash ||
        url.port === '0'
      )
        throw Error()
      // Parse only connection fields. URL options can never disable certificate checks.
      return {
        host: url.hostname,
        port: Number(url.port || 3306),
        user: decodeURIComponent(url.username),
        password,
        database,
        ssl: tls,
      }
    } catch (error) {
      if (error.code === 'DB_PASSWORD_PLACEHOLDER') throw error
      throw Object.assign(
        Error('DATABASE_URL không hợp lệ. Cần URL MySQL có tài khoản, mật khẩu và tên database.'),
        { code: 'DB_URL_INVALID' }
      )
    }
  }
  if (env.API_ONLY === 'true') throw Error('Thiếu DATABASE_URL cho API.')
  return {
    host: env.MYSQL_HOST,
    port: Number(env.MYSQL_PORT || 3306),
    user: env.MYSQL_USER,
    ssl: ca ? { ...tls, verifyIdentity: !['127.0.0.1', 'localhost'].includes(env.MYSQL_HOST) } : undefined,
    password: env.MYSQL_PASSWORD,
    database: env.MYSQL_DATABASE,
  }
}

export async function connect(env = process.env) {
  const pool = mysql.createPool({
    ...databaseOptions(env),
    charset: 'utf8mb4',
    dateStrings: true,
    decimalNumbers: true,
    connectionLimit: 8,
    timezone: 'Z',
    connectTimeout: env.DATABASE_URL ? 15000 : 5000,
  })
  try {
    await ensureDatabase(pool, env)
    return pool
  } catch (error) {
    await pool.end()
    throw error
  }
}

function startLocalServer(binary) {
  const config = path.resolve('.data/mysql.ini')
  const windows = process.platform === 'win32'
  const command = windows
    ? path.join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe')
    : binary
  const args = windows
    ? [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        fileURLToPath(new URL('./start-hidden.ps1', import.meta.url)),
        '-Server',
        path.resolve(binary),
        '-Config',
        config,
      ]
    : ['--defaults-file=' + config]
  const child = spawn(command, args, { windowsHide: true, detached: !windows, stdio: 'ignore' })
  child.unref()
  return child
}

const pending = new WeakMap()

// Share one startup attempt across simultaneous requests. Only retry the probe, never a user's SQL.
export function ensureDatabase(pool, env, launch = startLocalServer) {
  if (!pending.has(pool)) {
    const check = probe(pool, env, launch).finally(() => pending.delete(pool))
    pending.set(pool, check)
  }
  return pending.get(pool)
}

async function probe(pool, env, launch) {
  try {
    await pool.query('SELECT 1')
    return
  } catch (error) {
    if (env.DATABASE_URL || env.MYSQL_HOST !== '127.0.0.1' || !env.LOVIA_MYSQL_BIN) throw error
    if (error.code !== 'ECONNREFUSED') throw error
  }
  const child = launch(env.LOVIA_MYSQL_BIN)
  let failure
  child.once('error', (err) => {
    failure = err
  })
  child.once('exit', (code) => {
    if (code !== 0)
      failure = Object.assign(new Error('Không khởi động được MySQL.'), { code: 'MYSQL_START_FAILED' })
  })
  for (let n = 0; n < 60; n++) {
    await delay(300)
    if (failure) throw failure
    try {
      await pool.query('SELECT 1')
      return
    } catch (err) {
      if (n === 59 || err.code !== 'ECONNREFUSED') throw err
    }
  }
}

export async function schema(pool) {
  const sql = readFileSync(new URL('./schema.sql', import.meta.url), 'utf8')
  for (const statement of sql.split(';')) if (statement.trim()) await pool.query(statement)

  const columns = await rows(
    pool,
    `SELECT TABLE_NAME AS table_name, COLUMN_NAME AS field_name FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME IN ('video_templates','template_keywords')`
  )
  for (const [table, field, definition] of [
    ['video_templates', 'music_start', 'DOUBLE NULL DEFAULT 0'],
    ['video_templates', 'music_end', 'DOUBLE NULL DEFAULT NULL'],
    ['video_templates', 'media_url', 'VARCHAR(2048) NULL'],
    ['template_keywords', 'label', 'VARCHAR(100) NULL'],
    ['template_keywords', 'media_url', 'VARCHAR(2048) NULL'],
    ['template_keywords', 'submitted_at', 'TIMESTAMP(3) NULL'],
  ]) {
    if (!columns.some((row) => row.table_name === table && row.field_name === field)) {
      try {
        await pool.query(`ALTER TABLE ${table} ADD COLUMN ${field} ${definition}`)
      } catch (e) {
        if (e.code !== 'ER_DUP_FIELDNAME') throw e
      }
    }
  }

  // Existing accounts predate email verification. Never re-verify pending signups on restart.
  const verified = await one(
    pool,
    `SELECT COLUMN_DEFAULT AS initial_value FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='is_verified'`
  )
  if (!verified) {
    await pool.query(`ALTER TABLE users
      ADD is_verified BOOLEAN NOT NULL DEFAULT TRUE,
      ADD otp_code CHAR(64) CHARACTER SET ascii COLLATE ascii_bin,
      ADD otp_expires_at DATETIME`)
  }
  if (!verified || Number(verified.initial_value) !== 0) {
    await pool.query('ALTER TABLE users ALTER COLUMN is_verified SET DEFAULT FALSE')
  }
  const google = await one(
    pool,
    `SELECT COLUMN_NAME FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME='users' AND COLUMN_NAME='google_id'`
  )
  if (!google) {
    await pool.query(`ALTER TABLE users MODIFY password_hash VARCHAR(255) NULL,
      ADD google_id VARCHAR(255) CHARACTER SET ascii COLLATE ascii_bin UNIQUE,
      ADD auth_provider VARCHAR(8) GENERATED ALWAYS AS
        (CASE WHEN google_id IS NULL THEN 'password' WHEN password_hash IS NULL THEN 'google' ELSE 'both' END) STORED`)
  }
}
export async function transaction(pool, fn) {
  const c = await pool.getConnection()
  try {
    await c.beginTransaction()
    const value = await fn(c)
    await c.commit()
    return value
  } catch (err) {
    await c.rollback()
    throw err
  } finally {
    c.release()
  }
}
export async function rows(c, sql, args = []) {
  return (await c.execute(sql, args))[0]
}
export async function one(c, sql, args = []) {
  return (await rows(c, sql, args))[0]
}
