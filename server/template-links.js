import { normalize } from '../shared/search.js'
import { canonical, videoUrl } from '../shared/tiktok.js'
import { HttpError } from './places.js'
import { mediaFilter, topicKeywords } from './catalog.js'

export function keyword(value) {
  if (
    typeof value !== 'string' ||
    value.length > 100 ||
    /[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value)
  )
    throw new HttpError(400, 'Từ khóa không hợp lệ.')
  const clean = value.trim().replace(/\s+/gu, ' ')
  if (!clean) throw new HttpError(400, 'Nhập từ khóa để tìm mẫu.')
  return clean
}

// A submitted media link is only opened by the client.
export function mediaLink(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return null
  const invalid = new HttpError(400, 'Hãy dùng link HTTPS công khai kết thúc bằng .mp4 hoặc .m4a.')
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\\u0000-\u001f]/.test(value.trim()))
    throw invalid
  let url
  try {
    url = new URL(value.trim())
  } catch {
    throw invalid
  }
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !url.hostname.includes('.') ||
    /(?:\.local(?:host)?|\.\d+)\.?$/i.test(url.hostname) ||
    !/\.(mp4|m4a)$/i.test(url.pathname) ||
    url.href.length > 2048
  )
    throw invalid
  return url.href
}

export function parseShare(value) {
  const invalid = new HttpError(400, 'Hãy dán link HTTPS của một mẫu CapCut hoặc video TikTok.')
  if (typeof value !== 'string' || value.length > 2048 || /[\s\\]/.test(value.trim())) throw invalid
  let u
  try {
    u = new URL(value.trim())
  } catch {
    throw invalid
  }
  if (u.protocol !== 'https:' || u.username || u.password || u.port) throw invalid
  const host = u.hostname,
    path = u.pathname.replace(/\/$/, '')
  if (['capcut.com', 'www.capcut.com'].includes(host)) {
    const detail = path.match(/^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?template-detail\/(?:[^/]+\/)?(\d{17,20})$/i)
    if (detail) return { key: 'cc_' + detail[1], url: 'https://www.capcut.com' + path, source: 'CapCut' }
    const short = path.match(/^\/(?:t|tv2)\/([a-zA-Z0-9_-]{4,64})$/)
    if (short) return { key: 'ccs_' + path, url: 'https://www.capcut.com' + path + '/', source: 'CapCut' }
  }
  const clip = canonical(u.href)
  if (clip && /^\/@[\w.]+\/video\/\d{15,22}$/.test(path))
    return { key: 'tt_' + clip.id, url: videoUrl(clip), source: 'TikTok' }
  if (
    (['vm.tiktok.com', 'vt.tiktok.com'].includes(host) && /^\/[\w-]{4,64}$/.test(path)) ||
    (['tiktok.com', 'www.tiktok.com'].includes(host) && /^\/t\/[\w-]{4,64}$/.test(path))
  )
    return { key: 'tts_' + host + path, url: u.origin + path + '/', source: 'TikTok' }
  throw invalid
}

// CapCut publishes topic pages for some keywords. Only check after an explicit click.
export async function capcutDestination(q, request = fetch) {
  const slug = normalize(q)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
  if (slug) {
    const page = 'https://www.capcut.com/vi-vn/explore/' + slug
    try {
      const result = await request(page, {
        method: 'HEAD',
        redirect: 'manual',
        signal: AbortSignal.timeout(2800),
      })
      if (result.status === 200) return page + '?' + new URLSearchParams({ q })
    } catch {
      /* No public topic page available. */
    }
  }
  return (
    'https://www.google.com/search?' +
    new URLSearchParams({ q: 'site:capcut.com ' + q + ' template CapCut' })
  )
}

export function templateLinks(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS community_covers (
    template_id TEXT PRIMARY KEY, thumbnail_url TEXT, image BLOB, checked_at INTEGER NOT NULL
  )`)
  db.exec(
    'CREATE TABLE IF NOT EXISTS template_links (id INTEGER PRIMARY KEY, link_key TEXT NOT NULL, url TEXT NOT NULL, source TEXT NOT NULL, label TEXT NOT NULL, term TEXT NOT NULL, UNIQUE(link_key,term))'
  )
  if (
    !db
      .prepare('PRAGMA table_info(template_links)')
      .all()
      .some((c) => c.name === 'media_url')
  )
    db.exec('ALTER TABLE template_links ADD COLUMN media_url TEXT')
  const write = db.prepare(
    'INSERT OR IGNORE INTO template_links(link_key,url,source,label,term,media_url) VALUES(?,?,?,?,?,?)'
  )
  const list = db.prepare(
    'SELECT link_key,url,source,label,media_url FROM template_links WHERE term LIKE ? ESCAPE char(92) ORDER BY id DESC'
  )
  const catalog = db.prepare(
    'SELECT id,payload FROM capcut_templates ORDER BY edition DESC, position IS NULL, position'
  )
  return {
    list() {
      return db
        .prepare(
          `SELECT url,source,label,media_url,thumbnail_url FROM template_links
        LEFT JOIN community_covers ON template_id=link_key ORDER BY id DESC`
        )
        .all()
    },
    missingCovers(value, cutoff) {
      const key = value ? parseShare(value).key : null
      return db
        .prepare(
          `SELECT link_key AS id,url FROM template_links
        LEFT JOIN community_covers ON template_id=link_key WHERE thumbnail_url IS NULL
        AND (checked_at IS NULL OR checked_at < ?) AND (? IS NULL OR link_key=?) GROUP BY link_key`
        )
        .all(cutoff, key, key)
    },
    setCover(id, path, image, time) {
      db.prepare('INSERT OR REPLACE INTO community_covers VALUES(?,?,?,?)').run(id, path, image, time)
    },
    cover(path) {
      return db.prepare('SELECT image FROM community_covers WHERE thumbnail_url=? LIMIT 1').get(path)?.image
    },
    save(label, value, media) {
      if (!/[\p{L}\p{N}]/u.test(label) || /https?:\/\//i.test(label))
        throw new HttpError(400, 'Nhập chủ đề hoặc tên mẫu ở ô từ khóa.')
      const link = parseShare(value)
      const term = normalize(label)
      const file = mediaLink(media)
      const created = write.run(link.key, link.url, link.source, label, term, file).changes > 0
      if (
        !created &&
        file &&
        db.prepare('SELECT media_url FROM template_links WHERE link_key=? AND term=?').get(link.key, term)
          .media_url !== file
      )
        throw new HttpError(409, 'Từ khóa này đã lưu cùng mẫu. Hãy dùng từ khóa khác cho bản nhạc mới.')
      return created
    },
    search(q) {
      const accepts = mediaFilter(q)
      const terms = normalize(q).split(/\s+/)
      const words = terms.filter(
        (w) => !['mau', 'template', 'capcut', 'video', 'clip', 'tiktok', 'edit', 'trend'].includes(w)
      )
      const matches = (text) => (words.length ? words : terms).every((w) => normalize(text).includes(w))
      const found = new Map()
      const main = (words.length ? words : terms).reduce((a, b) => (a.length > b.length ? a : b))
      for (const { link_key, url, source, label, media_url } of list.iterate(
        '%' + main.replace(/[\\%_]/g, '\\$&') + '%'
      )) {
        if (!found.has(link_key) && matches(label))
          found.set(link_key, { url, source, label, ...(media_url && { media_url }) })
      }
      const capcut = []
      for (const row of catalog.iterate()) {
        const t = JSON.parse(row.payload)
        if (!accepts(t)) {
          found.delete(row.id)
          continue
        }
        const label = [
          t.name,
          t.song,
          t.title,
          t.author,
          t.count,
          t.unit,
          'capcut couple cap doi',
          topicKeywords(t.topics),
        ].join(' ')
        if (found.has(row.id) || matches(label)) {
          capcut.push(t)
          found.delete(row.id)
        }
      }
      return { capcut: capcut.slice(0, 60), shared: [...found.values()].slice(0, 30) }
    },
  }
}
