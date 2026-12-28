import { addressOf, mapsUrl } from '../../shared/travel.js'
import { parseShare } from '../template-links.js'
import { input } from '../places.js'
import { normalize } from '../../shared/search.js'
import { HttpError } from '../places.js'
import { rows, one } from './connect.js'

export async function insertPlace(c, owner, p, alias, category = 'khac', approved = false, review = null) {
  const { latitude, longitude } = p.location
  const url = mapsUrl(addressOf(p))
  await rows(
    c,
    `INSERT INTO places(id,name,name_no_accent,address,lat,lng,category,gmap_url,tiktok_url,status,alias,owner_key,website)
 VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE alias=IF(places.owner_key=VALUES(owner_key),VALUES(alias),places.alias)`,
    [
      p.id,
      p.name,
      normalize(p.name),
      p.address,
      latitude,
      longitude,
      category,
      url,
      review,
      approved ? 'approved' : 'pending',
      alias,
      owner,
      p.website || null,
    ]
  )
}
export function venues(pool) {
  return {
    managedPlaces: true,
    async savedPlaces(owner, words = []) {
      // Keep location and synonym ranking in discovery.js, narrow candidates in MySQL.
      const key = words
        .filter((w) => !['ho', 'chi', 'minh', 'khach', 'san', 'ca', 'phe'].includes(w))
        .sort((a, b) => b.length - a.length)[0]
      const list = await rows(
        pool,
        "SELECT * FROM places WHERE (status='approved' OR owner_key=?)" +
          (key
            ? " AND (INSTR(name_no_accent,?)>0 OR INSTR(CONCAT_WS(' ',alias,category,address),?)>0)"
            : '') +
          ' ORDER BY created_at DESC',
        key ? [owner, key, key] : [owner]
      )
      return list.map((p) => ({
        id: p.id,
        name: p.name,
        address: p.address,
        alias: p.alias + ' ' + p.category.replaceAll('_', ' '),
        location: { latitude: p.lat, longitude: p.lng },
        url: p.gmap_url,
        tiktokUrl: p.tiktok_url,
        website: p.website,
        source: 'lovia',
      }))
    },
    async savePlace(owner, p, alias, details = {}) {
      const link = details.tiktok_url ? parseShare(details.tiktok_url) : null
      if (link && link.source !== 'TikTok')
        throw new HttpError(400, 'Cần dùng link TikTok cho phần review.')
      await insertPlace(
        pool,
        owner,
        p,
        alias,
        details.category ? input(details.category, 64) : 'khac',
        false,
        link?.url || null
      )
    },
    async scores(list) {
      if (!list.length) return []
      const marks = await rows(
        pool,
        'SELECT place, ROUND(AVG(rating),1) rating, COUNT(*) count FROM place_reviews WHERE place IN (' +
          list.map(() => '?').join(',') +
          ') GROUP BY place',
        list.map((p) => p.id)
      )
      return list.map((p) => {
        const m = marks.find((r) => r.place === p.id)
        return { ...p, rating: m?.rating ?? null, count: m?.count ?? 0 }
      })
    },
    async reviews(id, owner) {
      const summary = await one(
        pool,
        'SELECT ROUND(AVG(rating),1) rating,COUNT(*) count FROM place_reviews WHERE place=?',
        [id]
      )
      const reviews = await rows(
        pool,
        'SELECT rating,comment AS text,updated,owner_key=? AS mine FROM place_reviews WHERE place=? ORDER BY mine DESC,updated DESC LIMIT 30',
        [owner, id]
      )
      return {
        id,
        ...summary,
        reviews: reviews.map((r) => ({
          ...r,
          mine: Boolean(r.mine),
          author: r.mine ? 'Bạn' : 'Thành viên Lovia',
        })),
      }
    },
    async review(id, owner, body) {
      if (body === null)
        return rows(pool, 'DELETE FROM place_reviews WHERE place=? AND owner_key=?', [id, owner])
      if (
        !Number.isInteger(body.rating) ||
        body.rating < 1 ||
        body.rating > 5 ||
        typeof body.text !== 'string' ||
        body.text.length > 600
      )
        throw new HttpError(400, 'Chọn 1–5 sao và viết tối đa 600 ký tự.')
      await rows(
        pool,
        'INSERT INTO place_reviews(place,owner_key,rating,comment,updated) VALUES(?,?,?,?,?) ON DUPLICATE KEY UPDATE rating=VALUES(rating),comment=VALUES(comment),updated=VALUES(updated)',
        [id, owner, body.rating, body.text.trim(), Date.now()]
      )
    },
  }
}
