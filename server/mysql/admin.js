import { legacyMix } from '../preview-sound.js'
import { normalize } from '../../shared/search.js'
import { HttpError, input } from '../places.js'
import { parseShare } from '../template-links.js'
import { savedPlace } from '../map-links.js'
import { loggedIn, admin, httpsImage } from './auth.js'
import { rows, one, transaction } from './connect.js'
import { insertPlace } from './venues.js'
import { templateId } from './catalog.js'
import { rangeError } from '../../shared/music-range.js'

function musicRange(data, current = {}) {
  const music_start = (data.music_start === undefined ? current.music_start : data.music_start) ?? 0
  const music_end = (data.music_end === undefined ? current.music_end : data.music_end) ?? null
  const error = rangeError(music_start, music_end)
  if (error) throw new HttpError(400, error)
  return { music_start, music_end }
}
const hasRange = (body) => body && ('music_start' in body || 'music_end' in body)

const requireRow = async (c, sql, id) => {
  const item = await one(c, sql, [id])
  if (!item) throw new HttpError(404, 'Không tìm thấy dữ liệu.')
  return item
}
function media(value) {
  const path = input(value, 2048)
  if (legacyMix(path)) throw new HttpError(400, 'Hãy chọn video gốc của mẫu.')
  if (/^\/(?:covers|previews|capcut)\/[\w-]+\.(?:webp|jpg|jpeg|png|mp4)$/i.test(path)) return path
  const url = httpsImage(path)
  if (/\.(mp4|mov|webm)(?:$|[?#])/i.test(url))
    throw new HttpError(400, 'Hãy dùng MP4 đã lưu trong /capcut/ hoặc /previews/.')
  return url
}
function template(data) {
  const link = parseShare(data.url)
  const title = input(data.title, 160)
  if (
    !Number.isInteger(data.duration) ||
    data.duration < 1 ||
    data.duration > 3600 ||
    !Number.isInteger(data.photo_count) ||
    data.photo_count < 1 ||
    data.photo_count > 500
  )
    throw new HttpError(400, 'Kiểm tra thời lượng và số ảnh.')
  const values = [
    title,
    normalize(title),
    input(data.tags, 600),
    link.source === 'CapCut' ? link.url : null,
    link.source === 'TikTok' ? link.url : null,
    media(data.preview_url),
    data.duration,
    data.photo_count,
    input(data.music_name, 200),
    input(data.badge, 32),
  ]
  return { id: templateId(link), values }
}
export function adminRoutes(api, store, json, sync) {
  const router = '/admin'
  // Serialize local refreshes with toggles so an earlier snapshot cannot undo a click.
  let pending = Promise.resolve()
  function ordered(task) {
    const result = pending.then(task)
    pending = result.catch(() => {})
    return result
  }
  const templates =
    "SELECT id,title,tags,capcut_url,tiktok_url,preview_url,duration,photo_count,music_name,music_start,music_end,badge,is_active,kind FROM video_templates ORDER BY kind='admin' DESC,created_at DESC,sort_order"
  async function pullTemplates() {
    const { items } = await sync()
    const online = new Map(items.map((t) => [t.id, t]))
    const local = await rows(store.pool, templates)
    let changed = false
    await transaction(store.pool, async (c) => {
      for (const row of local) {
        const match = online.get(row.id)
        if (!match) {
          row.localOnly = true
          continue
        }
        online.delete(row.id)
        const range = musicRange(match, row)
        if (
          Boolean(row.is_active) === Boolean(match.is_active) &&
          row.music_start === range.music_start &&
          row.music_end === range.music_end
        )
          continue
        Object.assign(row, range, { is_active: match.is_active })
        changed = true
        await rows(c, 'UPDATE video_templates SET is_active=?,music_start=?,music_end=? WHERE id=?', [
          row.is_active,
          row.music_start,
          row.music_end,
          row.id,
        ])
      }
    })
    if (changed) store.templatesChanged()
    return [...local, ...Array.from(online.values(), (t) => ({ ...t, onlineOnly: true }))]
  }
  // Local readers also see edits made directly on Render. Share one check across tabs.
  if (sync?.revision) {
    let seen,
      checking,
      nextCheck = 0
    store.checkOnline = () => {
      if (!checking && Date.now() >= nextCheck) {
        nextCheck = Date.now() + 2500
        checking = sync
          .revision()
          .then(async (revision) => {
            if (revision && revision !== seen) {
              await ordered(pullTemplates)
              seen = revision
            }
          })
          .catch(() => {
            nextCheck = Date.now() + 10000
          })
          .finally(() => {
            checking = null
          })
      }
    }
    api.get(['/templates', '/templates/revision'], (req, res, next) => {
      store.checkOnline()
      next()
    })
  }
  api.use(router, loggedIn, admin, json)
  api.get('/admin/:type', async (req, res) => {
    const query = {
      users:
        'SELECT id,name,email,role,is_active,is_verified,partner_id,created_at FROM users ORDER BY created_at DESC',
      places:
        "SELECT id,name,address,lat,lng,category,gmap_url,tiktok_url,status,created_at FROM places ORDER BY status='pending' DESC,created_at DESC",
      templates,
    }
    if (!Object.hasOwn(query, req.params.type)) throw new HttpError(404, 'Danh sách không hợp lệ.')
    if (sync && req.params.type === 'templates') {
      const list = await ordered(pullTemplates)
      return res.json(list)
    }
    res.json(await rows(store.pool, query[req.params.type]))
  })
  api.patch('/admin/users/:id', async (req, res) => {
    const id = Number(req.params.id)
    if (!Number.isSafeInteger(id) || id === req.account.id)
      throw new HttpError(400, 'Bạn không thể tự khóa hoặc đổi quyền của mình.')
    const { role, is_active } = req.body || {}
    if (!['admin', 'user'].includes(role) || typeof is_active !== 'boolean')
      throw new HttpError(400, 'Quyền hoặc trạng thái không hợp lệ.')
    await transaction(store.pool, async (c) => {
      const admins = await rows(
        c,
        "SELECT id FROM users WHERE is_active=1 AND role='admin' ORDER BY id FOR UPDATE"
      )
      if (!admins.some((a) => a.id === req.account.id))
        throw new HttpError(403, 'Bạn không còn quyền quản trị.')
      const target = await requireRow(c, 'SELECT id,is_verified FROM users WHERE id=? FOR UPDATE', id)
      if (!target.is_verified) throw new HttpError(409, 'Tài khoản này chưa xác minh email.')
      await rows(c, 'UPDATE users SET role=?,is_active=? WHERE id=?', [role, is_active, id])
      await rows(c, 'DELETE FROM login_sessions WHERE user_id=?', [id])
      if (!is_active) await rows(c, 'DELETE FROM pair_invites WHERE user_id=?', [id])
    })
    res.sendStatus(204)
  })
  api.post('/admin/templates', async (req, res) => {
    const { id, values } = template(req.body || {})
    const range = musicRange(req.body)
    try {
      await rows(
        store.pool,
        `INSERT INTO video_templates(id,title,title_no_accent,tags,capcut_url,tiktok_url,preview_url,duration,photo_count,music_name,badge,music_start,music_end,edited)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)`,
        [id, ...values, range.music_start, range.music_end]
      )
    } catch (e) {
      if (e.code === 'ER_DUP_ENTRY') throw new HttpError(409, 'Link này đã có. Hãy sửa mẫu hiện tại.')
      throw e
    }
    store.templatesChanged()
    res.status(201).json({ id })
  })
  async function edit(req, res) {
    const { id } = req.params
    const data = req.body || {}
    const full =
      req.method === 'PUT' && Object.keys(data).some((k) => !['music_start', 'music_end'].includes(k))
    if (!full && !hasRange(data)) throw new HttpError(400, 'Thiếu thông tin mẫu.')
    const values = full ? template(data).values : null
    await ordered(async () => {
      const current = await requireRow(
        store.pool,
        'SELECT music_start,music_end FROM video_templates WHERE id=?',
        id
      )
      const range = musicRange(data, current)
      if (
        full &&
        (await one(
          store.pool,
          'SELECT id FROM video_templates WHERE id<>? AND (capcut_url=? OR tiktok_url=?)',
          [id, values[3], values[4]]
        ))
      )
        throw new HttpError(409, 'Đã có mẫu dùng link này.')
      if (sync && hasRange(data)) await sync(id, range)
      const fields = full
        ? "title=?,title_no_accent=?,tags=?,capcut_url=?,tiktok_url=?,preview_url=?,duration=?,photo_count=?,music_name=?,badge=?,edited=1,kind='admin',"
        : ''
      await rows(store.pool, `UPDATE video_templates SET ${fields}music_start=?,music_end=? WHERE id=?`, [
        ...(values || []),
        range.music_start,
        range.music_end,
        id,
      ])
      store.templatesChanged()
    })
    res.sendStatus(204)
  }
  api.put('/admin/templates/:id', edit)
  api.patch('/admin/templates/:id', async (req, res) => {
    if (hasRange(req.body)) {
      if ('is_active' in req.body) throw new HttpError(400, 'Hãy lưu đoạn nhạc và trạng thái riêng.')
      return edit(req, res)
    }
    if (typeof req.body?.is_active !== 'boolean') throw new HttpError(400, 'Trạng thái không hợp lệ.')
    const { id } = req.params
    const active = req.body.is_active
    await ordered(async () => {
      if (sync) await sync(id, active)
      else await requireRow(store.pool, 'SELECT id FROM video_templates WHERE id=?', id)
      await rows(store.pool, 'UPDATE video_templates SET is_active=? WHERE id=?', [active, id])
      store.templatesChanged()
    })
    res.sendStatus(204)
  })
  api.post('/admin/places', async (req, res) => {
    const d = req.body || {}
    const p = savedPlace({ ...d, location: { latitude: d.lat, longitude: d.lng } })
    const review = d.tiktok_url ? parseShare(d.tiktok_url) : null
    if (review && review.source !== 'TikTok') throw new HttpError(400, 'Link review cần trỏ tới TikTok.')
    if (await one(store.pool, 'SELECT id FROM places WHERE id=?', [p.id]))
      throw new HttpError(409, 'Địa điểm đã có trong kho.')
    await insertPlace(store.pool, null, p, '', input(d.category, 64), true, review?.url || null)
    res.status(201).json({ id: p.id })
  })
  api.patch('/admin/places/:id', async (req, res) => {
    await requireRow(store.pool, 'SELECT id FROM places WHERE id=?', req.params.id)
    await rows(store.pool, "UPDATE places SET status='approved' WHERE id=?", [req.params.id])
    res.sendStatus(204)
  })
  api.delete('/admin/places/:id', async (req, res) => {
    await transaction(store.pool, async (c) => {
      await requireRow(c, 'SELECT id FROM places WHERE id=? FOR UPDATE', req.params.id)
      await rows(c, 'DELETE FROM place_reviews WHERE place=?', [req.params.id])
      await rows(c, 'DELETE FROM places WHERE id=?', [req.params.id])
    })
    res.sendStatus(204)
  })
}
