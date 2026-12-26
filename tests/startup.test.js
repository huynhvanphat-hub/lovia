import test from 'node:test'
import assert from 'node:assert/strict'
import { databaseOptions } from '../server/mysql/connect.js'
import { initialize } from '../server/mysql/store.js'
import { startupError } from '../server/mysql/startup-error.js'

test('Render URL accepts dotenv wrappers and encoded password', () => {
  const db = databaseOptions({
    DATABASE_URL: ' DATABASE_URL="mysql://tenant.app:p%23%40%25@db.example:4000/lovia" ',
  })
  assert.equal(db.password, 'p#@%')
  assert.equal(db.database, 'lovia')
  assert.ok(db.ssl.verifyIdentity)
})

test('Render diagnostics never echo driver text or credentials', async () => {
  for (const [url, code] of [
    ['mysql://user:secret@bad:invalid/lovia', 'DB_URL_INVALID'],
    ['mysql://user:<PASSWORD>@host:4000/lovia', 'DB_PASSWORD_PLACEHOLDER'],
  ]) {
    await assert.rejects(initialize({ DATABASE_URL: url }), (e) => {
      const text = startupError(e)
      assert.ok(text.includes(code) && text.includes('kết nối SQL'))
      assert.doesNotMatch(text, /secret|user:/)
      return true
    })
  }
  assert.match(startupError({ message: 'IP address not allowed' }), /Outbound/)
  assert.equal(startupError({ message: 'secret', errno: 1234 }), 'DB_UNKNOWN errno=1234')
})

const tidb = (password) =>
  'mysql://tenant.app:' + password + '@gateway01.ap-southeast-1.prod.aws.tidbcloud.com:4000/lovia'

test('TiDB General accepts the original placeholder with a separate secret', () => {
  const password = 'a%23#@?/: %xyz'
  const db = databaseOptions({ DATABASE_URL: tidb('<PASSWORD>'), TIDB_PASSWORD: password })
  assert.equal(db.user, 'tenant.app')
  assert.equal(db.password, password)
  assert.equal(db.host, 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com')
  assert.equal(db.database, 'lovia')
  assert.equal(db.port, 4000)
  assert.ok(db.ssl.rejectUnauthorized && db.ssl.verifyIdentity)
})

test('TiDB accepts both pasted delimiters and URL-encoded passwords', () => {
  for (const secret of ['a#b@c?/d%!', 'a/b', 'a?b', 'a#b', '100%', 'a@b', 'a:b']) {
    for (const value of [secret, encodeURIComponent(secret)]) {
      const db = databaseOptions({ DATABASE_URL: tidb(value) })
      assert.equal(db.password, secret)
      assert.equal(db.host, 'gateway01.ap-southeast-1.prod.aws.tidbcloud.com')
    }
  }
})

test('separate password is never sent to a lookalike host or used to override inline credentials', () => {
  const env = { TIDB_PASSWORD: 'secret' }
  assert.throws(
    () =>
      databaseOptions({
        ...env,
        DATABASE_URL: tidb('<PASSWORD>').replace('tidbcloud.com', 'tidbcloud.com.example.org'),
      }),
    { code: 'DB_PASSWORD_PLACEHOLDER' }
  )
  assert.throws(() => databaseOptions({ DATABASE_URL: tidb('<PASSWORD>') }), {
    code: 'DB_PASSWORD_PLACEHOLDER',
  })
  assert.equal(databaseOptions({ ...env, DATABASE_URL: tidb('inline') }).password, 'inline')
})
