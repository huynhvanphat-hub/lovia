import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { ensureDatabase } from '../server/mysql/connect.js'

const local = { MYSQL_HOST: '127.0.0.1', LOVIA_MYSQL_BIN: 'mysqld.exe' }
const refuse = (code) => {
  throw Object.assign(new Error(code), { code })
}

test('local MySQL starts once across concurrent requests and recovers again after shutdown', async () => {
  let running = false
  let launches = 0
  const pool = {
    async query(sql) {
      assert.equal(sql, 'SELECT 1')
      if (!running) refuse('ECONNREFUSED')
    },
  }
  function start(binary) {
    assert.equal(binary, local.LOVIA_MYSQL_BIN)
    launches++
    running = true
    return new EventEmitter()
  }
  await Promise.all(Array.from({ length: 8 }, () => ensureDatabase(pool, local, start)))
  await ensureDatabase(pool, local, start)
  assert.equal(launches, 1)
  running = false
  await ensureDatabase(pool, local, start)
  assert.equal(launches, 2)
})

test('remote servers, missing binaries and login failures never trigger startup', async () => {
  for (const [env, code] of [
    [{ ...local, MYSQL_HOST: 'db.example.com' }, 'ECONNREFUSED'],
    [{ MYSQL_HOST: '127.0.0.1' }, 'ECONNREFUSED'],
    [local, 'ER_ACCESS_DENIED_ERROR'],
  ]) {
    const pool = { query: async () => refuse(code) }
    await assert.rejects(
      ensureDatabase(pool, env, () => assert.fail('unexpected launch')),
      { code }
    )
  }
})
