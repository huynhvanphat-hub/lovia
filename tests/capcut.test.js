import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { catalog } from '../server/mysql/catalog.js'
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

test('Bản đầy đủ ưu tiên video có âm thanh của người dùng và chỉ công bố đường dẫn API', () => {
  const dir = mkdtempSync(join(tmpdir(), 'lovia-preview-'))
  const audio = previewSound(dir)
  const item = edition().items[0]
  const id = item.id.slice(3)
  assert.deepEqual(audio.describe([item]), [item])
  mkdirSync(join(dir, 'capcut'))
  const path = (name) => join(dir, 'capcut', id + name)
  writeFileSync(path('-99.mp4'), 'invalid')
  assert.equal(audio.file(item.id), undefined)
  writeFileSync(path('-01.mp4'), 'mix')
  const mixed = audio.describe([item])[0]
  assert.deepEqual(mixed.playback, { url: '/api/capcut/' + item.id + '/play', track: 'Thành Đô' })
  assert.equal(audio.file(item.id), path('-01.mp4'))
  writeFileSync(path('.mp4'), 'original')
  assert.equal(audio.file(item.id), path('.mp4'))
  assert.equal(audio.describe([item])[0].playback.track, null)
  assert.equal(audio.file('../' + item.id), undefined)
})

test('MP4 công khai có tiếng chỉ được dùng khi nghe thử đúng mẫu', async () => {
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
  assert.deepEqual(card.playback, { url, track: 'Thành Đô' })
  row.preview_url = t.preview
  assert.equal((await feed.current()).items[0].playback, undefined)
  row.preview_url = url
  row.capcut_url = 'https://www.capcut.com/template-detail/other/1234567891234567890'
  assert.equal((await feed.current()).items[0].playback, undefined)
})
