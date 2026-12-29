import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
import { collect, prepare, updateRows } from '../scripts/sync-previews.js'
import { videoArgs } from '../scripts/preview-media.js'
import { publishedPreviews } from '../server/preview-sound.js'
import { fetchItem, reportItems } from '../scripts/fetch-previews.js'

const url = 'https://www.capcut.com/template-detail/abc/1234567890123456789'
const alt = 'https://www.tiktok.com/@test/video/7573307441920707860'
const row = { id: 'db_id', capcut_url: url, tiktok_url: null, preview_url: '/covers/old.jpg' }
const [sample, tk] = collect(
  [{ url, name: 'Kiểm thử' }],
  [{ id: '7573307441920707860', author: 'test' }],
  [row]
)

function setup(t) {
  const root = mkdtempSync(join(tmpdir(), 'lovia-preview-'))
  t.after(() => rmSync(root, { recursive: true, force: true }))
  const folders = {
    inbox: join(root, 'input'),
    music: join(root, 'music'),
    output: join(root, 'output'),
    tmp: join(root, 'tmp'),
    pictureDir: join(root, 'pictures'),
  }
  Object.values(folders).forEach((dir) => mkdirSync(dir))
  return folders
}
function generate(...args) {
  return execFileSync(ffmpeg, ['-v', 'error', '-nostdin', ...args], { windowsHide: true })
}
const picture = ['-f', 'lavfi', '-i', 'color=size=720x1280:duration=1:rate=15']
const tone = ['-f', 'lavfi', '-i', 'sine=frequency=441:duration=1']

test('Báo cáo giữ đúng ID dài, không tải trùng hoặc chấp nhận tên tệp giả', () => {
  assert.equal(reportItems({ total: 3, pending: [sample, tk], failures: [tk] }).length, 2)
  assert.throws(() => reportItems({ total: 1, pending: [{ ...sample, key: tk.key }] }))
  assert.throws(() => reportItems({ total: 1, pending: [{ ...sample, key: '../out' }] }))
})
test('Tải hình TikTok đúng tên, không tải lại và không ghi đè khi còn thiếu tiếng', async (t) => {
  const opts = setup(t)
  const download = async (source, file) => {
    assert.equal(source, alt)
    generate(...picture, '-an', file)
  }
  const result = await fetchItem(tk, { ...opts, download })
  assert.equal(result.filename, tk.key + '.mp4')
  assert.equal(result.status, 'downloaded')
  assert.equal((await fetchItem(tk, { ...opts, download: () => assert.fail() })).status, 'existing')
  const waiting = await prepare(tk, { ...opts, offline: true })
  assert.equal(waiting.picture, true)
  assert.equal(waiting.preview_url, undefined)
  generate(...tone, join(opts.inbox, tk.key + '.m4a'))
  const ready = await prepare(tk, { ...opts, offline: true })
  assert.ok(ready.preview_url.startsWith('/previews/' + tk.key + '-'))
})
test('CapCut dùng hình dự phòng đúng ID và vẫn ghi lỗi tải trực tiếp', async (t) => {
  const opts = setup(t)
  generate(...picture, '-an', join(opts.pictureDir, sample.key.slice(3) + '.mp4'))
  const result = await fetchItem(sample, {
    ...opts,
    download: async () => {
      throw Error('không có luồng')
    },
  })
  assert.equal(result.status, 'cached')
  assert.equal(result.directError, 'không có luồng')
  assert.equal(result.hasAudio, false)
})

test('Đọc link theo ID chuỗi, gộp MySQL, chặn URL ngoài danh mục và định dạng có tiếng', () => {
  assert.equal(sample.key, 'cc_1234567890123456789')
  assert.deepEqual(sample.db, [row])
  assert.equal(tk.url, alt)
  assert.throws(() => collect([{ url: 'https://example.org/' }], [], []))
  const args = videoArgs(url, 'tmp.mp4')
  assert.match(args[args.indexOf('-f') + 1], /^bv\[acodec=none\][^/]+$/)
  assert.deepEqual(args.slice(-2), ['--', url])
})
test('MP4 từ máy giữ nguyên gói AAC và có thể dùng lại, không cần mạng', async (t) => {
  const opts = setup(t)
  const file = join(opts.inbox, sample.key + '.mp4')
  generate(...picture, ...tone, '-c:v', 'libx264', '-c:a', 'aac', file)
  const entry = await prepare(sample, { ...opts, offline: true })
  const dest = join(opts.output, entry.preview_url.split('/').pop())
  const audio = (path) => generate('-i', path, '-map', '0:a:0', '-c:a', 'copy', '-f', 'adts', 'pipe:1')
  assert.deepEqual(audio(file), audio(dest))
  const bytes = readFileSync(dest)
  assert.ok(bytes.indexOf('moov') < bytes.indexOf('mdat'))
  writeFileSync(join(opts.output, 'templates.json'), JSON.stringify({ [sample.key]: entry }))
  assert.equal(publishedPreviews(opts.output).get(url), entry.preview_url)
  rmSync(file)
  assert.equal(await prepare(sample, { ...opts, offline: true, previous: entry }), entry)
})
test('Thiếu tiếng không xuất bản, chấp nhận hình TikTok dự phòng kèm tiếng cục bộ', async (t) => {
  const opts = setup(t)
  const visited = []
  const download = async (source, file) => {
    visited.push(source)
    if (source === url) throw Error('Không có hình')
    generate(...picture, '-an', file)
  }
  const waiting = await prepare(sample, { ...opts, download, alternate: alt })
  assert.equal(waiting.pending, true)
  assert.equal(waiting.preview_url, undefined)
  assert.deepEqual(visited, [])
  generate(...tone, join(opts.inbox, sample.key + '.wav'))
  const entry = await prepare(sample, { ...opts, download, alternate: alt })
  assert.deepEqual(visited, [url, alt])
  assert.equal(entry.url, url)
  assert.match(entry.preview_url, /^\/previews\/cc_1234567890123456789-[a-f0-9]{16}\.mp4$/)
})
test('Có hình cục bộ và bản ghép Lovia thì không tải lại và chỉ xuất khi nhận tiếng gốc', async (t) => {
  const opts = setup(t)
  const template = { ...sample, listenId: '01' }
  const id = sample.key.slice(3)
  const capcut = join(opts.output, '..', 'capcut')
  mkdirSync(capcut)
  generate(...picture, ...tone, '-c:a', 'aac', join(capcut, id + '-01.mp4'))
  generate(...picture, '-an', join(opts.pictureDir, id + '.mp4'))
  const download = () => assert.fail('Không cần gọi yt-dlp')
  const waiting = await prepare(template, { ...opts, download })
  assert.equal(waiting.pending, true)
  assert.equal(waiting.picture, true)
  assert.equal('retainedMix' in waiting, false)
  assert.match(waiting.reason, /không có track/)
  assert.equal(waiting.preview_url, undefined)
  generate(...tone, join(opts.inbox, id + '.m4a'))
  const result = await prepare(template, { ...opts, download })
  assert.ok(result.preview_url.startsWith('/previews/' + template.key + '-'))
})
test('SQL chỉ cập nhật hàng đã đối chiếu, rollback nếu quản trị viên vừa đổi link', async () => {
  let rollback = false
  const db = {
    getConnection: async () => db,
    beginTransaction: async () => {},
    commit: async () => {},
    release() {},
    rollback: async () => {
      rollback = true
    },
    execute: async (sql, params) => {
      assert.match(sql, /preview_url <=> \?/)
      assert.deepEqual(params.slice(1), [row.id, url, null, row.preview_url])
      return [{ affectedRows: 0 }]
    },
  }
  await assert.rejects(updateRows(db, [{ row, url: '/previews/new.mp4' }]), /thay đổi/)
  assert.equal(rollback, true)
})
