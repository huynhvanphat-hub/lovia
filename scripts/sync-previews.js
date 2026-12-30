import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createHash, randomUUID } from 'node:crypto'
import { join, resolve } from 'node:path'
import { parseArgs } from 'node:util'
import { pathToFileURL } from 'node:url'
import { legacyMix, silentPreview, previewKey } from '../server/preview-sound.js'
import { parseShare } from '../server/template-links.js'
import { links } from '../server/clip-catalog.js'
import { videoUrl } from '../shared/tiktok.js'
import { connect, rows, transaction } from '../server/mysql/connect.js'
import { compress, downloadPicture, inspectSource, verifyPreview } from './preview-media.js'

const hash = (value) => createHash('sha256').update(value).digest('hex').slice(0, 16)
const json = (path, fallback) => (existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : fallback)
function save(path, data) {
  const tmp = path + '.' + randomUUID() + '.tmp'
  writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n')
  renameSync(tmp, path)
}
export function collect(weekly, clips, db) {
  const items = new Map()
  function add(url, title, row) {
    const link = parseShare(url)
    const key = previewKey(link)
    if (!items.has(key)) items.set(key, { key, url: link.url, platform: link.source, title, db: [] })
    if (row) items.get(key).db.push(row)
  }
  for (const t of weekly) add(t.url, t.name)
  for (const c of clips) add(videoUrl(c), '@' + c.author)
  for (const row of db) {
    const url = row.capcut_url || row.tiktok_url
    if (!url) continue
    try {
      add(url, row.title, row)
    } catch {
      console.warn('Bỏ qua URL không hợp lệ của mẫu', row.id)
    }
  }
  return [...items.values()]
}

export async function updateRows(pool, changes) {
  if (!changes.length) return 0
  return transaction(pool, async (c) => {
    let count = 0
    for (const { row, url } of changes) {
      if (row.preview_url === url) continue
      const result = await rows(
        c,
        'UPDATE video_templates SET preview_url=? WHERE id=? AND is_active=1 AND capcut_url <=> ? AND tiktok_url <=> ? AND preview_url <=> ?',
        [url, row.id, row.capcut_url, row.tiktok_url, row.preview_url]
      )
      if (result.affectedRows !== 1) throw Error('Dữ liệu vừa thay đổi, hãy chạy lại để tránh ghi đè.')
      count++
    }
    return count
  })
}

const existing = (dir, key, exts) => exts.map((ext) => join(dir, key + '.' + ext)).find(existsSync)
function original(dir, key, exts) {
  return existing(dir, key, exts) || (/^(cc|tt)_\d+$/.test(key) && existing(dir, key.slice(3), exts))
}

function pendingSource(t, picture) {
  return {
    pending: true,
    picture: Boolean(picture),
    reason: picture ? 'Video không có track âm thanh gốc' : 'Chưa có video gốc',
    required: picture ? [t.key + '.mp4', t.key + '.m4a'] : [t.key + '.mp4'],
  }
}

export async function prepare(
  t,
  {
    inbox,
    music,
    output,
    tmp,
    offline,
    previous,
    alternate,
    force,
    download = downloadPicture,
    pictureDir = '.tmp/full-video',
  }
) {
  if (
    !force &&
    previous?.url === t.url &&
    previous.preview_url?.startsWith('/previews/' + t.key + '-') &&
    /^\/previews\/[\w-]+\.mp4$/.test(previous.preview_url)
  ) {
    const file = join(output, previous.preview_url.slice('/previews/'.length))
    if (existsSync(file)) {
      try {
        await verifyPreview(file)
        return previous
      } catch {
        /* Replace only after the new file passes verification. */
      }
    }
  }
  const formats = ['mp4', 'mov', 'mkv', 'webm']
  let video, silent, audio
  async function findLocal(dir, key, extensions) {
    for (const ext of extensions) {
      const path = existing(dir, key, [ext])
      if (!path) continue
      if ((await inspectSource(path)).hasAudio) {
        video = path
        return
      }
      silent ||= path
    }
  }
  await findLocal(inbox, t.key, formats)
  if (!video && /^(cc|tt)_\d+$/.test(t.key)) await findLocal(inbox, t.key.slice(3), formats)
  if (!video && t.key.startsWith('cc_')) await findLocal(join(music, 'capcut'), t.key.slice(3), ['mp4'])
  const sources = [t.url]
  if (!video && alternate) {
    const alt = parseShare(alternate)
    if (alt.source !== 'TikTok') throw Error('Link thay thế phải là TikTok')
    sources.push(alt.url)
    if (/^tt_\d+$/.test(alt.key)) {
      await findLocal(inbox, alt.key, formats)
      if (!video) await findLocal(inbox, alt.key.slice(3), formats)
    }
  }
  if (!video) {
    video = silent || existing(inbox, t.key + '.video', ['mp4'])
    if (!video && /^cc_\d{17,20}$/.test(t.key)) video = existing(pictureDir, t.key.slice(3), ['mp4'])
    audio = original(inbox, t.key, ['m4a', 'wav', 'mp3', 'aac'])
    // A picture-only network request cannot supply missing original audio.
    if (!audio) return pendingSource(t, video)
  }
  if (!video) {
    if (offline) throw Error('Đã có tiếng nhưng thiếu hình. Bỏ --offline để thử tải hình.')
    const errors = []
    for (const [i, url] of sources.entries()) {
      const dest = join(tmp, t.key + '-' + i + '.mp4')
      try {
        await download(url, dest)
        video = dest
        break
      } catch (e) {
        errors.push(parseShare(url).source + ' ' + e.message)
      }
    }
    if (!video) throw Error(errors.join(' / '))
  }
  const file = join(tmp, t.key + '-ready.mp4')
  await compress(video, audio, file)
  const name = t.key + '-' + hash(readFileSync(file)) + '.mp4'
  renameSync(file, join(output, name))
  return { url: t.url, preview_url: '/previews/' + name }
}

async function main() {
  const { values: args } = parseArgs({
    options: {
      'no-db': { type: 'boolean' },
      offline: { type: 'boolean' },
      force: { type: 'boolean' },
      only: { type: 'string' },
      inbox: { type: 'string' },
    },
  })
  const music = resolve(process.env.MUSIC_DIR || 'music')
  const inbox = resolve(args.inbox || join(music, 'originals'))
  const output = resolve('public/previews')
  const manifest = join(output, 'templates.json')
  const mapping = join(music, 'preview-links.json')
  const index = json(manifest, {})
  const fallback = json(mapping, {})
  for (const dir of [inbox, output, music, '.tmp']) mkdirSync(dir, { recursive: true })
  const tmp = mkdtempSync(resolve('.tmp/preview-'))
  let pool
  try {
    if (!args['no-db'] && (process.env.MYSQL_HOST || process.env.DATABASE_URL)) pool = await connect()
    const db = pool
      ? await rows(
          pool,
          "SELECT id,title,capcut_url,tiktok_url,preview_url FROM video_templates WHERE is_active=1 AND kind IN ('weekly','admin')"
        )
      : []
    const weekly = json('server/weekly.json', {}).items
    const selected = args.only && new Set(args.only.split(',').map((key) => key.trim()))
    const items = collect(weekly, links, db).filter((t) => !selected || selected.has(t.key))
    if (!items.length || (selected && items.length !== selected.size)) throw Error('Không tìm thấy mã mẫu.')
    const pending = [],
      failures = [],
      changes = []
    let done = 0
    const verified = []
    for (const t of items) {
      if (t.platform === 'CapCut') fallback[t.key] ??= ''
    }
    if (!existsSync(mapping) || JSON.stringify(json(mapping, {})) !== JSON.stringify(fallback))
      save(mapping, fallback)
    const queue = items.values()
    async function worker() {
      for (const t of queue) {
        try {
          const result = await prepare(t, {
            inbox,
            music,
            output,
            tmp,
            offline: args.offline,
            force: args.force,
            previous: index[t.key],
            alternate: fallback[t.key] || t.db.find((r) => r.capcut_url && r.tiktok_url)?.tiktok_url,
          })
          if (result.pending) {
            const { key, title, platform, url } = t
            for (const row of t.db) {
              if (legacyMix(row.preview_url))
                changes.push({ row, url: silentPreview(row.id, row.capcut_url) })
            }
            pending.push({
              key,
              title,
              platform,
              url,
              required: result.required,
              reason: result.reason,
              picture: result.picture,
            })
            continue
          }
          index[t.key] = result
          verified.push({ key: t.key, preview_url: result.preview_url, sqlRows: t.db.length })
          for (const row of t.db) changes.push({ row, url: result.preview_url })
          done++
          console.log('OK', t.key, result.preview_url)
        } catch (e) {
          failures.push({ key: t.key, title: t.title, platform: t.platform, url: t.url, reason: e.message })
        }
      }
    }
    await Promise.all([worker(), worker()])
    if (done) save(manifest, index)
    const report = resolve('.tmp/preview-report.json')
    const updated = await updateRows(pool, changes)
    const matched = items.reduce((n, t) => n + t.db.length, 0)
    save(report, {
      total: items.length,
      ready: done,
      verified,
      sqlMatched: matched,
      sqlUpdated: updated,
      pending,
      failures,
    })
    console.log(
      'Bản đã xác minh được lưu trong public/previews/templates.json. Số hàng SQL đối chiếu:',
      matched
    )
    const manifestOnly = verified.filter((t) => !t.sqlRows).length
    if (manifestOnly)
      console.log(manifestOnly, 'mẫu có tiếng chỉ có trong danh mục tệp, không có hàng SQL tương ứng.')
    if (pending.length) {
      for (const platform of ['CapCut', 'TikTok']) {
        const list = pending.filter((t) => t.platform === platform)
        if (!list.length) continue
        const example = list[0]
        console.log(
          platform,
          'đang chờ bản gốc:',
          list.length,
          '| Đã có hình trên máy:',
          list.filter((t) => t.picture).length
        )
        console.log('Ví dụ cho', example.title, '→', example.required.join(' hoặc '))
      }
      console.log('Đặt tệp có tiếng vào', inbox, 'rồi chạy lại. Chi tiết từng mẫu có trong báo cáo.')
    }
    for (const platform of ['CapCut', 'TikTok']) {
      const list = failures.filter((f) => f.platform === platform)
      if (!list.length) continue
      console.log('\n' + platform + ' chưa xử lý (' + list.length + ')')
      for (const f of list) console.log(f.key, f.title, '—', f.reason, '\n ', f.url)
    }
    console.log('\nBáo cáo', report)
    if (failures.some((t) => t.platform === 'CapCut')) console.log('Bổ sung link TikTok', mapping)
    console.log(
      'Bản gốc sẵn sàng',
      done + '/' + items.length,
      '| Chờ tệp',
      pending.length,
      '| Lỗi',
      failures.length,
      '| SQL đã cập nhật',
      updated
    )
    if (failures.length || pending.length) process.exitCode = 2
  } finally {
    rmSync(tmp, { recursive: true, force: true })
    await pool?.end()
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((e) => {
    console.error('Đồng bộ bị dừng.', e.code || e.message)
    process.exitCode = 1
  })
