import { readFileSync } from 'node:fs'
import { connect, schema, transaction, one, rows } from './connect.js'
import { catalog, saveLink, weeklyInsert, publishWeek, syncPreviewUrls } from './catalog.js'
import { venues, insertPlace } from './venues.js'
import { workshops } from '../workshops.js'
import { edition } from '../capcut.js'
import { importCapcutCollection } from './capcut-collection.js'

// Import the moderation decision made before the two admin panels were distinguished.
// Record it once so a later "Bật mẫu" on the website survives restarts and weekly updates.
export async function importTemplateVisibility(pool) {
  await transaction(pool, async (c) => {
    const applied = await rows(c, 'INSERT IGNORE INTO migrations(name) VALUES(?)', [
      'visibility-cc_7691608778327723285-v1',
    ])
    if (applied.affectedRows)
      await rows(c, "UPDATE video_templates SET is_active=0 WHERE id=? AND kind='weekly'", [
        'cc_7691608778327723285',
      ])
  })
}

// Correct the existing edition just once, leaving future admin edits intact.
export async function importMusicNames(pool, seed) {
  if (seed.date !== '2026-12-25') return
  const targets = seed.items.filter((t) => t.id !== 'cc_7691608778327723285')
  if (!targets.length) return
  await transaction(pool, async (c) => {
    const applied = await rows(c, 'INSERT IGNORE INTO migrations(name) VALUES(?)', [
      'capcut-music-names-2026-12-25-v1',
    ])
    if (!applied.affectedRows) return
    await rows(
      c,
      `UPDATE video_templates SET music_name = CASE id
       ${targets.map(() => 'WHEN ? THEN ?').join(' ')} ELSE music_name END
       WHERE kind='weekly' AND edition=? AND id IN (${targets.map(() => '?').join(',')})`,
      [...targets.flatMap((t) => [t.id, t.song]), seed.date, ...targets.map((t) => t.id)]
    )
  })
}

export async function seedPublicPlaces(c) {
  const places = JSON.parse(readFileSync(new URL('./places.json', import.meta.url), 'utf8'))
  const values = places.map((p) => [
    p.id,
    p.name,
    p.name_no_accent,
    p.address,
    p.lat,
    p.lng,
    p.category,
    p.gmap_url,
    p.tiktok_url,
    p.alias,
    p.website,
    'approved',
  ])
  await c.query(
    `INSERT INTO places
    (id,name,name_no_accent,address,lat,lng,category,gmap_url,tiktok_url,alias,website,status)
    VALUES ? ON DUPLICATE KEY UPDATE id=id`,
    [values]
  )
}

export async function initialize(env, legacy) {
  let stage = 'kết nối SQL'
  let pool
  try {
    pool = await connect(env)
    stage = 'tạo hoặc cập nhật bảng'
    await schema(pool)
    stage = 'khởi tạo dữ liệu'
    if (!(await one(pool, "SELECT name FROM migrations WHERE name='initial'"))) {
      const cloud = env.API_ONLY === 'true'
      const source = cloud ? null : legacy()
      await transaction(pool, async (c) => {
        await rows(c, "INSERT INTO migrations(name) VALUES('initial')")
        if (cloud) {
          await seedPublicPlaces(c)
          return
        }
        for (const t of source.capcut_templates)
          await weeklyInsert(c, JSON.parse(t.payload), t.edition, t.position)
        for (const p of workshops) await insertPlace(c, null, p, p.alias, 'workshop', true)
        for (const p of source.saved_places) await insertPlace(c, p.owner, { ...p, location: p }, p.alias)
        for (const t of source.template_links) await saveLink(c, t.label, t.url, t.media_url)
        for (const r of source.place_reviews)
          await rows(c, 'INSERT INTO place_reviews VALUES(?,?,?,?,?)', [
            r.place,
            r.owner,
            r.rating,
            r.comment,
            r.updated,
          ])
        for (const f of source.favorites)
          await rows(c, 'INSERT INTO favorites VALUES(?,?)', [f.owner, f.template])
      })
    }
    stage = 'kiểm tra tệp mẫu'
    const seed = edition()
    stage = 'đồng bộ mẫu video'
    const last = await one(pool, 'SELECT MAX(edition) AS dt FROM video_templates')
    if (!last.dt || last.dt < seed.date) await publishWeek(pool, seed)
    else await syncPreviewUrls(pool, seed.items)
    await importMusicNames(pool, seed)
    await importCapcutCollection(pool)
    if (env.API_ONLY === 'true') await importTemplateVisibility(pool)
    return { pool, ...catalog(pool), ...venues(pool) }
  } catch (e) {
    e.loviaStage = stage
    await pool?.end()
    throw e
  }
}
