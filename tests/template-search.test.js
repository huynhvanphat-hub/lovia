import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
import { parseShare, capcutDestination } from '../server/template-links.js'
import { edition } from '../server/capcut.js'

test('Chỉ nhận URL mẫu hoặc video, bỏ theo dõi và không truy cập URL người dùng', async () => {
  const invalid = [
    'https://capcut.com.fake.net/t/foobar',
    'https://www.tiktok.com/search?q=abc',
    'http://www.capcut.com/t/abcd/',
    'https://x@www.capcut.com/t/abcd/',
    'https://www.capcut.com/',
    'https://example.org',
    'javascript:alert(1)',
  ]
  for (const value of invalid) assert.throws(() => parseShare(value))
  assert.equal(
    parseShare('https://www.capcut.com/t/Zabc1234/?token=A').url,
    'https://www.capcut.com/t/Zabc1234/'
  )
  assert.equal(
    parseShare('https://www.tiktok.com/@lovia/video/1234567890123456789?lang=vi').url,
    'https://www.tiktok.com/@lovia/video/1234567890123456789'
  )
  assert.equal(parseShare('https://vt.tiktok.com/Zabc1234/').source, 'TikTok')
  const failed = await capcutDestination('Mưa & nắng', async () => {
    throw Error('Offline')
  })
  assert.equal(new URL(failed).searchParams.get('q'), 'site:capcut.com Mưa & nắng template CapCut')
})

test('Tìm nội bộ, dùng chung link, chống trùng và giữ dữ liệu sau khởi động lại', async () => {
  const root = mkdtempSync(join(tmpdir(), 'lovia-lookup-'))
  const calls = []
  async function run(fn) {
    const { app, close } = createApp({
      root,
      env: {},
      request: async (url, opts) => {
        calls.push([url, opts.method])
        return { status: 200 }
      },
    })
    const server = app.listen(0, '127.0.0.1')
    await once(server, 'listening')
    try {
      const url = 'http://127.0.0.1:' + server.address().port + '/api/'
      const search = async (q) =>
        (await fetch(url + 'template-search?' + new URLSearchParams({ q }))).json()
      const save = (query, link, media_url) =>
        fetch(url + 'template-links', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query, url: link, media_url }),
        })
      await fn({ search, save, url })
    } finally {
      server.close()
      close()
    }
  }
  const link = 'https://www.capcut.com/t/Zxyz12345/'
  await run(async ({ search, save, url }) => {
    const christmas = edition()
      .items.filter((t) => t.topics.includes('christmas'))
      .map((t) => t.id)
    for (const query of ['mẫu Giáng sinh', 'giang sinh', 'noel', 'Christmas', 'Xmas cặp đôi']) {
      const matches = await search(query)
      assert.deepEqual(
        matches.capcut.map((t) => t.id),
        christmas
      )
    }
    const twoPhotos = await search('Giáng sinh 2 ảnh')
    assert.deepEqual(
      twoPhotos.capcut.map((t) => t.id),
      edition()
        .items.filter((t) => t.topics.includes('christmas') && t.count === 2 && t.unit === 'ảnh')
        .map((t) => t.id)
    )
    const first = edition().items[0]
    assert.ok((await search(first.name)).capcut.some((t) => t.id === first.id))
    assert.equal((await search('hoang hon')).templates, undefined)
    assert.deepEqual(await search('truc xanh 7396'), { clips: [], capcut: [], shared: [] })
    assert.equal((await save('Trúc Xanh 7396', link + '?share=private')).status, 201)
    assert.equal((await save('  truc  xanh 7396 ', link)).status, 200)
    assert.equal((await save('Biệt danh 439', first.url)).status, 201)
    const alias = await search('biet danh 439')
    assert.equal(alias.capcut[0].id, first.id)
    assert.equal(alias.shared.length, 0)
    assert.equal((await save('spam', 'https://test.invalid')).status, 400)
    const tt = 'https://vt.tiktok.com/Zclip123/'
    assert.equal((await save('Đoạn phim', tt, 'https://example.com/video.mp4.exe')).status, 400)
    assert.equal((await save('Đoạn phim', tt, 'https://example.com/video.MP4?q=1')).status, 201)
    assert.equal((await save('', 'https://vt.tiktok.com/abcd/')).status, 400)
    assert.equal(calls.length, 0)
    const response = await fetch(url + 'capcut-search?' + new URLSearchParams({ q: 'Tình Yêu' }), {
      redirect: 'manual',
    })
    const topic = new URL(response.headers.get('location'))
    assert.equal(topic.searchParams.get('q'), 'Tình Yêu')
    assert.deepEqual(calls, [['https://www.capcut.com/vi-vn/explore/tinh-yeu', 'HEAD']])
  })
  await run(async ({ search, url }) => {
    const list = await (await fetch(url + 'template-links')).json()
    assert.equal(list.length, 3)
    assert.equal(list[0].media_url, 'https://example.com/video.MP4?q=1')
    const matches = await search('xanh truc')
    assert.deepEqual(matches.shared, [{ label: 'Trúc Xanh 7396', url: link, source: 'CapCut' }])
  })
})
