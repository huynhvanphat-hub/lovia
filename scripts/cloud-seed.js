import { writeFileSync } from 'node:fs'
import { connect, rows } from '../server/mysql/connect.js'

if (process.env.DATABASE_URL || !['127.0.0.1', 'localhost'].includes(process.env.MYSQL_HOST))
  throw Error('Chỉ xuất địa điểm từ MySQL cục bộ.')
const db = await connect()
try {
  const places = await rows(
    db,
    `SELECT id,name,name_no_accent,address,lat,lng,category,gmap_url,tiktok_url,alias,website
    FROM places WHERE status='approved' AND owner_key IS NULL ORDER BY id`
  )
  if (!places.length) throw Error('Không có địa điểm công khai.')
  for (const p of places) {
    for (const field of ['website', 'tiktok_url', 'gmap_url']) {
      if (!p[field]) continue
      const url = new URL(p[field])
      if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password)
        throw Error('Cần kiểm tra liên kết địa điểm.')
      if (field !== 'gmap_url') {
        url.search = ''
        url.hash = ''
        p[field] = url.href
      } else if (
        url.hostname !== 'www.google.com' ||
        [...url.searchParams.keys()].some((k) => !['api', 'query'].includes(k))
      )
        throw Error('Cần kiểm tra liên kết bản đồ.')
    }
  }
  writeFileSync(
    new URL('../server/mysql/places.json', import.meta.url),
    JSON.stringify(places, null, 2) + '\n'
  )
  console.log('Số địa điểm công khai đã xuất', places.length)
} finally {
  await db.end()
}
