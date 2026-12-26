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
