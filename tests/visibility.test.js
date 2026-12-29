import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateKeyPairSync } from 'node:crypto'
import { receiveVisibility, signedRequest } from '../server/mysql/visibility.js'

function fixture() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519')
  const seen = new Set()
  const state = { id: 'cc_123', is_active: true }
  const connection = {
    async beginTransaction() {},
    async commit() {},
    async rollback() {},
    release() {},
    async execute(sql, params) {
      if (sql.startsWith('DELETE FROM visibility_requests')) return [{}]
      if (sql.startsWith('INSERT IGNORE INTO visibility_requests')) {
        const inserted = !seen.has(params[0])
        seen.add(params[0])
        return [{ affectedRows: Number(inserted) }]
      }
      if (sql.startsWith('SELECT id,title')) return [[state]]
      if (sql.startsWith('SELECT id FROM video_templates')) return [params[0] === state.id ? [state] : []]
      assert.equal(sql, 'UPDATE video_templates SET is_active=? WHERE id=?')
      assert.equal(params[1], state.id)
      state.is_active = params[0]
      return [{ affectedRows: 1 }]
    },
  }
  const pool = { getConnection: async () => connection }
  return {
    state,
    issue: (...args) => signedRequest(privateKey, ...args),
    send: (req) => receiveVisibility(pool, publicKey, req),
  }
}

test('Ẩn và bật mẫu theo lệnh của máy quản trị, không áp dụng lại lệnh cũ', async () => {
  const { issue, send, state } = fixture()
  const hide = issue(state.id, false)
  await send(hide)
  assert.equal((await send(issue())).items[0].is_active, false)
  await send(issue(state.id, true))
  await assert.rejects(send(hide), { status: 409 })
  await assert.rejects(send(issue('cc_missing', false)), { status: 404 })
  assert.equal(state.is_active, true)
})

test('Từ chối lệnh không ký, hết hạn, sai máy hoặc đổi mẫu và trạng thái', async () => {
  const { issue, send, state } = fixture()
  const hide = issue(state.id, false)
  for (const bad of [
    undefined,
    {},
    { ...hide, expires: 0 },
    { ...hide, active: true },
    { ...hide, id: 'cc_456' },
    fixture().issue(state.id, false),
  ])
    await assert.rejects(send(bad), { status: 403 })
  assert.equal(state.is_active, true)
})
