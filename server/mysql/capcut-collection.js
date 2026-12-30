import { existsSync, readFileSync } from 'node:fs'
import { parseShare } from '../template-links.js'
import { publishedPreviews } from '../preview-sound.js'
import { normalize } from '../../shared/search.js'
import { rows, transaction } from './connect.js'

// A standalone collection must not replace the weekly edition or re-enable hidden cards.
export async function importCapcutCollection(pool) {
  return transaction(pool, async (db) => {
    const migration = await rows(db, 'INSERT IGNORE INTO migrations(name) VALUES(?)', [
      'capcut-2026-12-30-v1',
    ])
    if (!migration.affectedRows) return 0
    const items = JSON.parse(readFileSync(new URL('./capcut-dec30.json', import.meta.url), 'utf8'))
    const videos = publishedPreviews()
    const existing = await rows(
      db,
      'SELECT id,capcut_url FROM video_templates WHERE capcut_url IS NOT NULL'
    )
    const used = new Set(existing.map((row) => row.id))
    for (const row of existing) {
      const id = row.capcut_url.match(/\/(\d{17,20})\/?(?:[?#].*)?$/)?.[1]
      if (id) used.add('cc_' + id)
    }
    let count = 0
    for (const [index, t] of items.entries()) {
      if (!/^cc_\d{17,20}$/.test(t.id) || parseShare(t.url).key !== t.id)
        throw Error('Mã mẫu CapCut không khớp đường dẫn.')
      if (used.has(t.id)) continue
      const cover = '/capcut/' + t.id + '.webp'
      const silent = '/capcut/' + t.id.slice(3) + '.mp4'
      const preview =
        videos.get(t.url) ||
        (existsSync(new URL('../../public' + silent, import.meta.url)) ? silent : cover)
      await rows(
        db,
        `INSERT INTO video_templates
         (id,title,title_no_accent,tags,capcut_url,preview_url,duration,photo_count,music_name,
          music_start,music_end,badge,kind,sort_order,metadata)
         VALUES(?,?,?,?,?,?,?,?,?,0,NULL,'Mới','admin',?,?)`,
        [
          t.id,
          t.title,
          normalize(t.title),
          t.tags,
          t.url,
          preview,
          t.duration,
          t.count,
          t.song,
          index,
          JSON.stringify({ cover, author: t.author, uses: t.uses, unit: 'ảnh' }),
        ]
      )
      used.add(t.id)
      count++
    }
    return count
  })
}
