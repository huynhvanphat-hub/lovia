import {
  constants,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseShare } from '../server/template-links.js'
import { downloadPicture, inspectSource } from './preview-media.js'

export function reportItems(report) {
  const rows = [...(report.pending || []), ...(report.failures || [])]
  if (!Number.isInteger(report.total) || rows.length > report.total) throw Error('Báo cáo không hợp lệ')
  const seen = new Map()
  for (const { key, url, title } of rows) {
    const link = parseShare(url)
    if (!/^(cc|tt)_\d{15,22}$/.test(key) || key !== link.key || link.url !== url)
      throw Error('Mã và URL không khớp trong báo cáo')
    if (!seen.has(key)) seen.set(key, { key, url, title, platform: link.source })
  }
  return [...seen.values()]
}

async function checkPicture(file) {
  const info = await inspectSource(file, true)
  if (info.hasAudio) throw Error('Luồng hình chứa tiếng ngoài dự kiến')
}

export async function fetchItem(item, { inbox, tmp, pictureDir, download = downloadPicture }) {
  const filename = item.key + '.mp4'
  const target = join(inbox, filename)
  if (existsSync(target)) {
    const { hasAudio } = await inspectSource(target, true)
    return { ...item, filename, status: 'existing', hasAudio }
  }
  const file = join(tmp, filename)
  let from = file,
    directError
  try {
    await download(item.url, file)
    await checkPicture(file)
  } catch (error) {
    directError = error.message
    const cached = join(pictureDir, item.key.slice(3) + '.mp4')
    if (!item.key.startsWith('cc_') || !existsSync(cached)) throw error
    await checkPicture(cached)
    from = cached
  }
  // Do not overwrite a recording added by the user during the download.
  copyFileSync(from, target, constants.COPYFILE_EXCL)
  return { ...item, filename, status: directError ? 'cached' : 'downloaded', directError, hasAudio: false }
}

async function main() {
  const report = resolve('.tmp/preview-report.json')
  const items = reportItems(JSON.parse(readFileSync(report, 'utf8')))
  const inbox = resolve(process.env.MUSIC_DIR || 'music', 'originals')
  mkdirSync(inbox, { recursive: true })
  const tmp = mkdtempSync(resolve('.tmp/fetch-preview-'))
  const resultFile = resolve('.tmp/preview-downloads.json')
  const errorsFile = resolve('.tmp/preview-download-errors.txt')
  const results = []
  const queue = items.values()
  async function worker() {
    for (const t of queue) {
      try {
        results.push(await fetchItem(t, { inbox, tmp, pictureDir: resolve('.tmp/full-video') }))
      } catch (e) {
        results.push({
          ...t,
          status: 'failed',
          error: e.code ? 'Kiểm tra tệp hoặc công cụ (' + e.code + ')' : e.message,
        })
      }
      console.log(results.length + '/' + items.length, t.key, results.at(-1).status)
    }
  }
  try {
    await Promise.all([worker(), worker()])
    const errors = results.filter((r) => r.directError || r.error)
    const lines = errors.map((r) =>
      [
        r.key,
        r.title,
        r.url,
        r.directError || r.error,
        r.status === 'cached' ? 'Đã dùng phần hình có sẵn' : 'Chưa lưu được video',
      ].join(' | ')
    )
    writeFileSync(resultFile, JSON.stringify(results, null, 2) + '\n')
    writeFileSync(errorsFile, '\uFEFF' + lines.join('\r\n') + '\r\n')
    const count = (status) => results.filter((r) => r.status === status).length
    console.log(
      'Tải hình mới',
      count('downloaded'),
      '| Dùng hình cũ',
      count('cached'),
      '| Đã có',
      count('existing'),
      '| Thất bại',
      count('failed')
    )
    console.log('Danh sách lỗi tải trực tiếp:', errorsFile)
    for (const line of lines) console.log(line)
  } finally {
    rmSync(tmp, { recursive: true, force: true })
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main().catch((error) => {
    console.error('Dừng tải mẫu.', error.code || error.message)
    process.exitCode = 1
  })
