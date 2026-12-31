import { createHash } from 'node:crypto'
import { legacyMix, silentPreview, publishedPreviews } from '../preview-sound.js'
import { normalize } from '../../shared/search.js'
import { categories, mediaFilter, topicKeywords } from '../catalog.js'
import { mediaLink, parseShare } from '../template-links.js'
import { HttpError } from '../places.js'
import { one, rows, transaction } from './connect.js'

export const digest = (s) => createHash('sha256').update(s).digest('hex')
export const templateId = (link) => (/^cc_\d+$/.test(link.key) ? link.key : 'link_' + digest(link.key))
// Migrate existing weekly rows without replacing an administrator's custom preview.
export async function syncPreviewUrls(pool, items, previews = publishedPreviews()) {
  if (!items.length) return
  const byId = new Map(items.map((t) => [t.id, t]))
  const candidates = await rows(
    pool,
    `SELECT id,capcut_url,preview_url FROM video_templates WHERE kind='weekly' AND edited=0
     AND id IN (${items.map(() => '?').join(',')})`,
    items.map((t) => t.id)
  )
  const changes = []
  for (const row of candidates) {
    const item = byId.get(row.id)
    if (!item || row.capcut_url !== item.url) continue
    const next = previews.get(item.url) || item.preview
    if (
      next !== row.preview_url &&
      (legacyMix(row.preview_url) ||
        row.preview_url === item.preview ||
        row.preview_url?.startsWith('/previews/' + row.id + '-'))
    )
      changes.push([next, row.id, item.url, row.preview_url])
  }
  if (!changes.length) return
  await transaction(pool, async (c) => {
    for (const args of changes)
      await rows(
        c,
        "UPDATE video_templates SET preview_url=? WHERE id=? AND kind='weekly' AND edited=0 AND capcut_url=? AND preview_url=?",
        args
      )
  })
}

function card(t) {
  const { playback, listenId, ...meta } = t.metadata || {}
  const preview = legacyMix(t.preview_url) ? silentPreview(t.id, t.capcut_url) : t.preview_url
  const video = /\.mp4(?:$|[?#])/i.test(preview)
  return {
    ...meta,
    id: t.id,
    name: t.title,
    title: meta.title || t.title,
    author: meta.author || 'Lovia',
    url: t.capcut_url || t.tiktok_url,
    platform: t.capcut_url ? 'CapCut' : 'TikTok',
    badge: t.badge,
    preview: video ? preview : null,
    media_url: t.kind === 'admin' ? t.media_url : null,
    cover: video ? meta.cover || '/heart.svg' : preview || '/heart.svg',
    song: t.music_name || 'Âm thanh gốc',
    music_start: t.music_start ?? 0,
    music_end: t.music_end ?? null,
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
      publishedPreviews().get(t.url) || preview,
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
export async function saveLink(c, label, value, media) {
  if (!/[\p{L}\p{N}]/u.test(label) || /https?:\/\//i.test(label))
    throw new HttpError(400, 'Hãy dùng tên hoặc chủ đề của mẫu.')
  const link = parseShare(value),
    id = templateId(link)
  const file = mediaLink(media)
  await rows(
    c,
    `INSERT INTO video_templates(id,title,title_no_accent,capcut_url,tiktok_url,media_url,kind) VALUES(?,?,?,?,?,?,'shared') ON DUPLICATE KEY UPDATE id=id`,
    [
      id,
      label,
      normalize(label),
      link.source === 'CapCut' ? link.url : null,
      link.source === 'TikTok' ? link.url : null,
      file,
    ]
  )
  if (!(await one(c, 'SELECT is_active FROM video_templates WHERE id=?', [id])).is_active)
    throw new HttpError(409, 'Mẫu đã được quản trị viên ẩn.')
  const term = normalize(label)
  const created = await rows(
    c,
    'INSERT IGNORE INTO template_keywords(template_id,keyword,label,media_url,submitted_at) VALUES(?,?,?,?,CURRENT_TIMESTAMP(3))',
    [id, term, label, file]
  )
  if (!created.affectedRows && file) {
    const prior = await one(
      c,
      'SELECT media_url FROM template_keywords WHERE template_id=? AND keyword=?',
      [id, term]
    )
    if (prior?.media_url !== file)
      throw new HttpError(409, 'Từ khóa này đã lưu cùng mẫu. Hãy dùng từ khóa khác cho bản nhạc mới.')
  }
  return created.affectedRows > 0
}
export function catalog(pool) {
  const publicItems = "is_active=1 AND kind<>'shared'"
  return {
    async visibleClips(clips) {
      if (!clips.length) return clips
      const hidden = await rows(
        pool,
        'SELECT tiktok_url FROM video_templates WHERE is_active=0 AND tiktok_url IS NOT NULL'
      )
      const ids = new Set(hidden.map((row) => row.tiktok_url.match(/\/video\/(\d+)/)?.[1]))
      return clips.filter((clip) => !ids.has(clip.id))
    },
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
      save: (label, value, media) => transaction(pool, (c) => saveLink(c, label, value, media)),
      async list() {
        return rows(
          pool,
          `SELECT COALESCE(k.label,IF(k.keyword=t.title_no_accent,t.title,k.keyword)) AS label,
          COALESCE(t.capcut_url,t.tiktok_url) AS url, IF(t.capcut_url IS NULL,'TikTok','CapCut') AS source,
          k.media_url, c.thumbnail_url FROM template_keywords k JOIN video_templates t ON t.id=k.template_id
          LEFT JOIN community_covers c ON c.template_id=t.id
          WHERE t.is_active=1 ORDER BY k.submitted_at DESC,t.created_at DESC,k.template_id,k.keyword`
        )
      },
      missingCovers(value, cutoff) {
        return rows(
          pool,
          `SELECT t.id,COALESCE(t.capcut_url,t.tiktok_url) AS url
          FROM video_templates t LEFT JOIN community_covers c ON c.template_id=t.id
          WHERE t.is_active=1 AND EXISTS (SELECT 1 FROM template_keywords k WHERE k.template_id=t.id)
          AND c.thumbnail_url IS NULL AND (c.checked_at IS NULL OR c.checked_at < ?)
          ${value ? 'AND t.id=?' : ''} ORDER BY t.created_at DESC`,
          value ? [cutoff, templateId(parseShare(value))] : [cutoff]
        )
      },
      setCover(id, path, image, time) {
        return rows(
          pool,
          `INSERT INTO community_covers(template_id,thumbnail_url,image,checked_at)
          VALUES(?,?,?,?) ON DUPLICATE KEY UPDATE thumbnail_url=COALESCE(VALUES(thumbnail_url),thumbnail_url),
          image=COALESCE(VALUES(image),image),checked_at=VALUES(checked_at)`,
          [id, path, image, time]
        )
      },
      async cover(path) {
        const row = await one(
          pool,
          `SELECT c.image FROM community_covers c JOIN video_templates t
          ON t.id=c.template_id WHERE c.thumbnail_url=? AND t.is_active=1 LIMIT 1`,
          [path]
        )
        return row?.image
      },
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
