import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
import { edition, publish } from '../server/capcut.js'

const week = edition()
for (const item of week.items) {
  const media = 'public' + item.preview
  const result = spawnSync(
    ffmpeg,
    ['-hide_banner', '-xerror', '-i', media, '-map', '0:v:0', '-f', 'null', '-'],
    { windowsHide: true, encoding: 'utf8' }
  )
  const streams = result.stderr?.split('Stream mapping:')[0] || ''
  if (result.status !== 0 || /Audio:/.test(streams) || !/Video: h264.*360x640/.test(streams))
    throw Error('Cần video H.264 dọc 360×640 không tiếng ' + media)
}
if (!process.argv.includes('--check')) {
  if (process.env.DATABASE_URL || process.env.MYSQL_HOST) {
    const { connect } = await import('../server/mysql/connect.js')
    const { publishWeek } = await import('../server/mysql/catalog.js')
    const pool = await connect()
    try {
      await publishWeek(pool, week)
    } finally {
      await pool.end()
    }
  } else {
    mkdirSync('.data', { recursive: true })
    const db = new DatabaseSync('.data/lovia.sqlite', { timeout: 4000 })
    try {
      publish(db, week)
    } finally {
      db.close()
    }
  }
}
console.log(
  week.date,
  week.items.length,
  'mẫu',
  process.argv.includes('--check') ? 'hợp lệ' : 'đã cập nhật'
)
