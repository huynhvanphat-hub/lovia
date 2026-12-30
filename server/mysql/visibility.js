import { createPrivateKey, createPublicKey, randomUUID, sign, verify } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HttpError } from '../places.js'
import { one, rows, transaction } from './connect.js'
import { rangeError } from '../../shared/music-range.js'

const host = 'lovia-api-j7fq.onrender.com'
const route = '/template-visibility'
const lifetime = 90_000
const isRange = (value) => value !== null && typeof value === 'object' && !Array.isArray(value)
const message = ({ nonce, expires, id, active }) =>
  Buffer.from(
    JSON.stringify(
      isRange(active)
        ? ['lovia-music-range-v1', host, nonce, expires, id, active.music_start, active.music_end]
        : ['lovia-visibility-v1', host, nonce, expires, id, active]
    )
  )

export function signedRequest(key, id = null, active = null) {
  const command = { nonce: randomUUID(), expires: Date.now() + lifetime, id, active }
  return { ...command, signature: sign(null, message(command), key).toString('base64url') }
}

export async function receiveVisibility(pool, key, command) {
  const { nonce, expires, id, active, signature } = command || {}
  const list = id === null && active === null
  const now = Date.now()
  if (
    typeof nonce !== 'string' ||
    !/^[a-f0-9-]{36}$/.test(nonce) ||
    !Number.isSafeInteger(expires) ||
    expires <= now ||
    expires > now + lifetime + 5000 ||
    (!list &&
      (typeof id !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,96}$/.test(id) ||
        (typeof active !== 'boolean' &&
          (!isRange(active) || rangeError(active.music_start, active.music_end))))) ||
    typeof signature !== 'string' ||
    !/^[\w-]{86}$/.test(signature) ||
    !verify(null, message(command), key, Buffer.from(signature, 'base64url'))
  )
    throw new HttpError(403, 'Không thể xác thực yêu cầu đồng bộ mẫu.')
  return transaction(pool, async (c) => {
    await rows(c, 'DELETE FROM visibility_requests WHERE expires_at<?', [now - lifetime])
    const inserted = await rows(c, 'INSERT IGNORE INTO visibility_requests VALUES(?,?)', [nonce, expires])
    if (!inserted.affectedRows) throw new HttpError(409, 'Yêu cầu đã được xử lý.')
    if (list) {
      return {
        items: await rows(
          c,
          'SELECT id,title,kind,capcut_url,tiktok_url,is_active,music_start,music_end FROM video_templates'
        ),
      }
    }
    if (!(await one(c, 'SELECT id FROM video_templates WHERE id=? FOR UPDATE', [id])))
      throw new HttpError(404, 'Mẫu chưa có trên website.')
    if (isRange(active)) {
      await rows(c, 'UPDATE video_templates SET music_start=?,music_end=? WHERE id=?', [
        active.music_start,
        active.music_end,
        id,
      ])
      return { id, music_start: active.music_start, music_end: active.music_end }
    }
    await rows(c, 'UPDATE video_templates SET is_active=? WHERE id=?', [active, id])
    return { id, active }
  })
}

// One enrolled Lovia installation. No user credentials or database access are shared.
export function visibilitySync(api, store, env, root, json, limit) {
  if (env.API_ONLY === 'true') {
    if (env.RENDER_EXTERNAL_HOSTNAME === host && env.LOVIA_DISABLE_VISIBILITY_SYNC !== 'true') {
      const key = createPublicKey(readFileSync(new URL('./visibility-device.pub', import.meta.url)))
      api.post(route, limit(60), json, async (req, res) => {
        const result = await receiveVisibility(store.pool, key, req.body)
        if (result.id) store.templatesChanged()
        res.json(result)
      })
    }
    return
  }
  if (env.LOVIA_SYNC_VISIBILITY !== 'true') return
  const sync = async (id, active) => {
    try {
      const key = createPrivateKey(readFileSync(join(root, 'visibility-owner', 'device.pem')))
      const response = await fetch('https://' + host + '/api' + route, {
        method: 'POST',
        redirect: 'error',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(signedRequest(key, id, active)),
        signal: AbortSignal.timeout(65_000),
      })
      if (response.status === 404 && id)
        throw new HttpError(409, 'Mẫu chưa có trên website. Hãy tải lại danh sách.')
      if (!response.ok) throw Error()
      const data = await response.json()
      if (isRange(active)) {
        if (
          data.id !== id ||
          data.music_start !== active.music_start ||
          data.music_end !== active.music_end
        )
          throw Error()
      } else if (id ? data.id !== id || data.active !== active : !Array.isArray(data.items)) throw Error()
      return data
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(503, 'Chưa xác nhận được trạng thái trên website. Vui lòng tải lại và thử lại.')
    }
  }
  sync.revision = async () => {
    const response = await fetch('https://' + host + '/api/templates/revision', {
      redirect: 'error',
      signal: AbortSignal.timeout(5000),
    })
    if (!response.ok) throw Error()
    return (await response.json()).revision
  }
  return sync
}
