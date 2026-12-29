import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalog, syncPreviewUrls } from '../server/mysql/catalog.js'
import { previewSound } from '../server/preview-sound.js'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { edition, capcut, publish } from '../server/capcut.js'

test('CapCut catalogue validates links and preserves saved templates when publishing a new edition', () => {
  const db = new DatabaseSync(':memory:')
  try {
    db.exec('CREATE TABLE favorites(template TEXT,owner TEXT)')
    const feed = capcut(db)
    const week = edition()
    assert.deepEqual(feed.current(), week)
    const regular = week.items.filter((item) => !item.topics.includes('christmas'))
    assert.ok(week.items.length >= 15 && week.items.length <= 25)
    assert.ok(regular.length <= 20)
    assert.throws(() => edition({ ...week, items: [...regular, ...regular] }), /15–20/)
    const [first, second] = week.items
    assert.ok(feed.has(first.id))
    assert.throws(() => edition({ ...week, items: [] }))
    assert.throws(() => edition({ ...week, items: week.items.map(() => first) }))
    assert.throws(() =>
      edition({
        ...week,
        items: [{ ...first, url: first.url.replace('.com/', '.com.invalid/') }, ...week.items.slice(1)],
      })
    )
    db.prepare('INSERT INTO favorites VALUES(?,?)').run(first.id, 'a')
    const date = new Date(Date.parse(week.date) + 7 * 86400000).toISOString().slice(0, 10)
    publish(db, { date, items: week.items.slice(1) })
    assert.deepEqual(feed.current().items[0], second)
    assert.deepEqual(feed.archived('a'), [first])
    assert.deepEqual(feed.archived('b'), [])
    assert.throws(() => publish(db, week))
    assert.equal(capcut(db).current().date, date)
  } finally {
    db.close()
  }
})

test('Chỉ phát bản gốc có URL và mã tệp khớp, bỏ qua bản ghép cũ', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lovia-preview-'))
  const audio = previewSound(dir)
  const [item, other] = edition().items
  const id = item.id.slice(3)
  mkdirSync(join(dir, 'capcut'))
  writeFileSync(join(dir, 'capcut', id + '-01.mp4'), 'mix')
  const old = { ...item, playback: { url: '/capcut/' + id + '-01.mp4', track: 'Thành Đô' } }
  assert.equal(audio.describe([old])[0].playback, undefined)
  assert.equal(audio.file(item.id), undefined)
  const file = item.id + '-0123456789abcdef.mp4'
  const preview_url = '/previews/' + file
  writeFileSync(join(dir, file), 'original')
  const set = (url) =>
    writeFileSync(join(dir, 'templates.json'), JSON.stringify({ [item.id]: { url, preview_url } }))
  set(other.url)
  assert.equal(audio.describe([other])[0].playback, undefined)
  set(item.url)
  const [card] = audio.describe([old])
  assert.equal(card.preview, preview_url)
  assert.deepEqual(card.playback, { url: preview_url, track: null })
  assert.equal(audio.file(item.id), join(dir, file))
})

test('Đồng bộ MySQL thay bản ghép cũ bằng hình đúng mẫu và bỏ qua đường dẫn đã chuẩn', async () => {
  const [a, b] = edition().items
  const old = a.preview.replace('.mp4', '-01.mp4')
  const calls = []
  const pool = {
    getConnection: async () => pool,
    beginTransaction: async () => {},
    commit: async () => {},
    rollback: async () => {},
    release() {},
    execute: async (sql, params) => {
      if (sql.includes('SELECT'))
        return [
          [
            { id: a.id, capcut_url: a.url, preview_url: old },
            { id: b.id, capcut_url: b.url, preview_url: b.preview },
          ],
        ]
      calls.push(params)
      return [{ affectedRows: 1 }]
    },
  }
  await syncPreviewUrls(pool, [a, b])
  assert.deepEqual(calls, [[a.preview, a.id, a.url, old]])
})

test('Thẻ SQL không bao giờ trả URL nhạc ghép', async () => {
  const t = edition().items[0]
  const id = t.id.slice(3)
  const url = '/capcut/' + id + '-01.mp4'
  const row = { id: t.id, capcut_url: t.url, preview_url: url, tags: '', kind: 'weekly' }
  const pool = { execute: async () => [[row]] }
  const feed = catalog(pool).capcut
  const {
    items: [card],
  } = await feed.current()
  assert.equal(card.preview, t.preview)
  assert.equal(card.playback, undefined)
  row.preview_url = t.preview
  assert.equal((await feed.current()).items[0].playback, undefined)
  row.preview_url = url
  row.capcut_url = 'https://www.capcut.com/template-detail/other/1234567891234567890'
  assert.equal((await feed.current()).items[0].playback, undefined)
})
