import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { songs } from '../../shared/music.js'
import { assets } from '../capcut.js'
import { normalize } from '../../shared/search.js'
import { categories, mediaFilter, topicKeywords } from '../catalog.js'
import { parseShare } from '../template-links.js'
import { HttpError } from '../places.js'
import { one, rows, transaction } from './connect.js'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const templateId = (link) => (/^cc_\d+$/.test(link.key) ? link.key : 'link_' + digest(link.key))
// Only opt in a weekly preview when its corresponding public mix was shipped.
function publishedMix(item) {
  const id = /^cc_(\d{17,20})$/.exec(item.id)?.[1]
  if (!id || item.preview !== '/capcut/' + id + '.mp4' || !/^\d\d$/.test(item.listenId)) return
  const file = id + '-' + item.listenId + '.mp4'
  if (existsSync(new URL(file, assets))) return '/capcut/' + file
}

// A release can add sound to the current edition without republishing its catalogue.
export async function syncPreviewUrls(pool, items) {
  const mixes = new Map()
  for (const item of items) {
    const url = publishedMix(item)
    if (url) mixes.set(item.id, { item, url })
  }
  if (!mixes.size) return
  const candidates = await rows(
    pool,
    `SELECT id,preview_url FROM video_templates
    WHERE kind='weekly' AND edited=0 AND preview_url=CONCAT('/capcut/',SUBSTRING(id,4),'.mp4')
    AND id IN (${Array.from(mixes.keys(), () => '?').join(',')})`,
    [...mixes.keys()]
  )
  if (!candidates.length) return
  await transaction(pool, async (c) => {
    for (const row of candidates) {
      const { item, url } = mixes.get(row.id)
      await rows(
        c,
        `UPDATE video_templates SET preview_url=?
        WHERE id=? AND kind='weekly' AND edited=0 AND capcut_url=? AND preview_url=?`,
        [url, item.id, item.url, item.preview]
      )
    }
  })
}

function card(t) {
  const meta = t.metadata || {}
  const mix = /^\/capcut\/(\d{17,20})-(\d\d)\.mp4$/.exec(t.preview_url)
  const hasMix = mix && t.id === 'cc_' + mix[1] && t.capcut_url?.endsWith('/' + mix[1])
  const video = /\.mp4(?:$|[?#])/i.test(t.preview_url)
  return {
    ...meta,
    id: t.id,
    name: t.title,
    title: meta.title || t.title,
    author: meta.author || 'Lovia',
    url: t.capcut_url || t.tiktok_url,
    platform: t.capcut_url ? 'CapCut' : 'TikTok',
    badge: t.badge,
    // Autoplay the small muted loop. Only request the full MP4 on a user gesture.
    preview: hasMix ? '/capcut/' + mix[1] + '.mp4' : video ? t.preview_url : null,
    ...(hasMix && {
      playback: { url: t.preview_url, track: songs.find((s) => s.id === mix[2])?.title ?? null },
    }),
    cover: video ? meta.cover || '/heart.svg' : t.preview_url,
    song: t.music_name || 'Âm thanh gốc',
    unit: meta.unit || 'ảnh',
    seconds: t.duration,
    count: t.photo_count,
    uses: meta.uses || 0,
    topics: t.tags
      .split(',')
      .map((k) => k.trim())
      .filter((k) => Object.hasOwn(categories, k)),
  }
}
export async function weeklyInsert(c, t, date, position) {
  const { id, name, url, topics, song, seconds, count, preview, ...meta } = t
  await rows(
    c,
    `INSERT INTO video_templates(id,title,title_no_accent,tags,capcut_url,preview_url,duration,photo_count,music_name,badge,kind,edition,sort_order,metadata)
 VALUES(?,?,?,?,?,?,?,?,?,'Hot','weekly',?,?,?)
 ON DUPLICATE KEY UPDATE sort_order=VALUES(sort_order),edition=VALUES(edition),
 kind=IF(video_templates.edited,video_templates.kind,'weekly'),title=IF(video_templates.edited,video_templates.title,VALUES(title)),title_no_accent=IF(video_templates.edited,video_templates.title_no_accent,VALUES(title_no_accent)),
 tags=IF(video_templates.edited,video_templates.tags,VALUES(tags)),capcut_url=IF(video_templates.edited,video_templates.capcut_url,VALUES(capcut_url)),preview_url=IF(video_templates.edited,video_templates.preview_url,VALUES(preview_url)),
 duration=IF(video_templates.edited,video_templates.duration,VALUES(duration)),photo_count=IF(video_templates.edited,video_templates.photo_count,VALUES(photo_count)),music_name=IF(video_templates.edited,video_templates.music_name,VALUES(music_name)),
 metadata=VALUES(metadata)`,
    [
      id,
      name,
      normalize(name),
      topics.join(','),
      url,
      publishedMix(t) || preview,
      seconds,
      count,
      song,
      date,
      position,
      JSON.stringify(meta),
    ]
  )
}
export async function publishWeek(pool, week) {
  await transaction(pool, async (c) => {
    const last = await one(c, 'SELECT MAX(edition) AS dt FROM video_templates')
    if (last.dt > week.date) throw Error('Đã có danh sách mới hơn.')
    await c.query("UPDATE video_templates SET sort_order=NULL WHERE kind='weekly'")
    for (const [i, t] of week.items.entries()) await weeklyInsert(c, t, week.date, i)
  })
}
export async function saveLink(c, label, value) {
  if (!/[\p{L}\p{N}]/u.test(label) || /https?:\/\//i.test(label))
    throw new HttpError(400, 'Hãy dùng tên hoặc chủ đề của mẫu.')
  const link = parseShare(value),
    id = templateId(link)
  await rows(
    c,
    `INSERT INTO video_templates(id,title,title_no_accent,capcut_url,tiktok_url,kind) VALUES(?,?,?,?,?,'shared') ON DUPLICATE KEY UPDATE id=id`,
    [
      id,
      label,
      normalize(label),
      link.source === 'CapCut' ? link.url : null,
      link.source === 'TikTok' ? link.url : null,
    ]
  )
  if (!(await one(c, 'SELECT is_active FROM video_templates WHERE id=?', [id])).is_active)
    throw new HttpError(409, 'Mẫu đã được quản trị viên ẩn.')
  return (
    (
      await rows(c, 'INSERT IGNORE INTO template_keywords(template_id,keyword) VALUES(?,?)', [
        id,
        normalize(label),
      ])
    ).affectedRows > 0
  )
}
export function catalog(pool) {
  const publicItems = "is_active=1 AND kind<>'shared'"
  return {
    capcut: {
      async current() {
        const list = await rows(
          pool,
          `SELECT * FROM video_templates WHERE ${publicItems} AND (kind='admin' OR sort_order IS NOT NULL) ORDER BY kind='admin' DESC, sort_order, created_at DESC`
        )
        return {
          date: list.find((t) => t.edition)?.edition || new Date().toISOString().slice(0, 10),
          items: list.map(card),
        }
      },
      async has(id) {
        return !!(await one(pool, `SELECT id FROM video_templates WHERE id=? AND ${publicItems}`, [id]))
      },
      async archived(owner) {
        return (
          await rows(
            pool,
            `SELECT t.* FROM video_templates t JOIN favorites f ON f.template=t.id WHERE f.owner_key=? AND t.kind='weekly' AND t.sort_order IS NULL AND t.is_active=1`,
            [owner]
          )
        ).map(card)
      },
    },
    templateLinks: {
      save: (label, value) => transaction(pool, (c) => saveLink(c, label, value)),
      async search(q) {
        const accepts = mediaFilter(q)
        const terms = normalize(q).split(/\s+/)
        const filtered = terms.filter(
          (w) => !['mau', 'template', 'capcut', 'video', 'clip', 'tiktok', 'edit', 'trend'].includes(w)
        )
        const words = filtered.length ? filtered : terms
        const topicText = normalize(
          [
            'couple cap doi giut giut remix anh doan tiktok capcut',
            topicKeywords(Object.keys(categories)),
          ].join(' ')
        )
        const key = words.filter((w) => !topicText.includes(w)).sort((a, b) => b.length - a.length)[0]
        const list = await rows(
          pool,
          `SELECT t.*, (SELECT GROUP_CONCAT(keyword SEPARATOR ' ') FROM template_keywords k WHERE k.template_id=t.id) aliases FROM video_templates t WHERE is_active=1
          ${key ? "AND (INSTR(t.title_no_accent,?)>0 OR INSTR(CONCAT_WS(' ',t.tags,t.music_name,CAST(t.metadata AS CHAR),t.photo_count),?)>0 OR EXISTS(SELECT 1 FROM template_keywords k WHERE k.template_id=t.id AND INSTR(k.keyword,?)>0))" : ''}
          ORDER BY edition DESC,sort_order IS NULL,sort_order,created_at DESC`,
          key ? [key, key, key] : []
        )
        const capcut = [],
          shared = []
        for (const t of list) {
          const item = card(t)
          if (t.kind !== 'shared' && !accepts(item)) continue
          const label = normalize(
            [
              t.title_no_accent,
              t.tags,
              t.aliases,
              t.music_name,
              t.metadata?.author,
              t.metadata?.title,
              t.photo_count,
              item.unit,
              item.platform,
              topicKeywords(item.topics),
              t.kind === 'shared' ? '' : 'couple cap doi',
            ].join(' ')
          )
          if (!words.every((w) => label.includes(w))) continue
          if (t.kind === 'shared') shared.push({ label: t.title, url: item.url, source: item.platform })
          else capcut.push(item)
        }
        return { capcut: capcut.slice(0, 60), shared: shared.slice(0, 30) }
      },
    },
    async favorites(owner) {
      return (
        await rows(
          pool,
          'SELECT f.template FROM favorites f LEFT JOIN video_templates t ON f.template=t.id WHERE f.owner_key=? AND COALESCE(t.is_active,1)=1',
          [owner]
        )
      ).map((r) => r.template)
    },
    async save(owner, id, enabled) {
      await rows(
        pool,
        enabled
          ? 'INSERT IGNORE INTO favorites(owner_key,template) VALUES(?,?)'
          : 'DELETE FROM favorites WHERE owner_key=? AND template=?',
        [owner, id]
      )
    },
  }
}
