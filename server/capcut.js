import { readFileSync, statSync } from 'node:fs'
import { categories } from './catalog.js'

export const assets = new URL('../public/capcut/', import.meta.url)

export function edition(
  data = JSON.parse(readFileSync(new URL('./weekly.json', import.meta.url), 'utf8'))
) {
  const { date, items } = data
  // Keep the weekly selection intact when a seasonal collection is featured alongside it.
  const extra = Array.isArray(items) ? items.filter((t) => t?.topics?.includes('christmas')).length : 0
  if (
    !/^\d{4}-\d\d-\d\d$/.test(date) ||
    new Date(date).toISOString().slice(0, 10) !== date ||
    !Array.isArray(items) ||
    items.length < 15 ||
    items.length > 20 + Math.min(extra, 5)
  )
    throw Error('Cần ngày hợp lệ, 15–20 mẫu mỗi tuần và tối đa 25 mẫu khi có bộ Giáng sinh.')
  const seen = new Set()
  return {
    date,
    items: items.map((t) => {
      const id = /^https:\/\/www\.capcut\.com\/(?:vi-vn\/)?template-detail\/[^/?#\\\s]+\/(\d{17,20})$/.exec(
        t.url
      )?.[1]
      if (
        !id ||
        seen.has(id) ||
        ![t.name, t.song, t.author, t.title].every((v) => typeof v === 'string' && v.trim()) ||
        !Array.isArray(t.topics) ||
        !t.topics.length ||
        !t.topics.every((k) => Object.hasOwn(categories, k)) ||
        ![t.count, t.seconds, t.uses].every((n) => Number.isSafeInteger(n) && n > 0) ||
        !['ảnh', 'đoạn'].includes(t.unit)
      )
        throw Error('Kiểm tra lại mẫu CapCut ' + t.name)
      seen.add(id)
      for (const ext of ['webp', 'mp4']) {
        const file = statSync(new URL(id + '.' + ext, assets))
        if (!file.isFile() || !file.size) throw Error('Thiếu dữ liệu cho ' + id)
      }
      return { ...t, id: 'cc_' + id, cover: '/capcut/' + id + '.webp', preview: '/capcut/' + id + '.mp4' }
    }),
  }
}

// A new edition replaces the ordering only. Old links remain available to their owners.
export function publish(db, { date, items } = edition()) {
  db.exec('BEGIN IMMEDIATE')
  try {
    db.exec(
      'CREATE TABLE IF NOT EXISTS capcut_templates (id TEXT PRIMARY KEY, edition TEXT NOT NULL, position INTEGER, payload TEXT NOT NULL)'
    )
    const active = db.prepare('SELECT max(edition) AS date FROM capcut_templates').get().date
    if (active && active > date) throw Error('Đã có danh sách mới hơn.')
    db.exec('UPDATE capcut_templates SET position=NULL WHERE position IS NOT NULL')
    const put = db.prepare(
      'INSERT INTO capcut_templates VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET edition=excluded.edition, position=excluded.position, payload=excluded.payload'
    )
    items.forEach((item, i) => put.run(item.id, date, i, JSON.stringify(item)))
    db.exec('COMMIT')
  } catch (err) {
    db.exec('ROLLBACK')
    throw err
  }
}
export function capcut(db) {
  const seed = edition()
  const installed = db
    .prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='capcut_templates'")
    .get()
  if (
    !installed ||
    !db.prepare('SELECT 1 FROM capcut_templates WHERE edition>=? AND position IS NOT NULL').get(seed.date)
  )
    publish(db, seed)
  const current = db.prepare(
    'SELECT edition,payload FROM capcut_templates WHERE position IS NOT NULL ORDER BY position'
  )
  const archived = db.prepare(
    'SELECT c.payload FROM capcut_templates c JOIN favorites f ON c.id=f.template WHERE f.owner=? AND c.position IS NULL'
  )
  const find = db.prepare('SELECT 1 FROM capcut_templates WHERE id=?')
  return {
    current() {
      const rows = current.all()
      return { date: rows[0]?.edition, items: rows.map((r) => JSON.parse(r.payload)) }
    },
    archived(owner) {
      return archived.all(owner).map((r) => JSON.parse(r.payload))
    },
    has(id) {
      return !!find.get(id)
    },
  }
}
