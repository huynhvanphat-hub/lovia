import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { once } from 'node:events'
import { createApp } from '../server/app.js'
import { fetchCover } from '../server/community-covers.js'
import sharp from 'sharp'
import { parseShare, capcutDestination } from '../server/template-links.js'
import { edition } from '../server/capcut.js'

async function testImage() {
  const image = await sharp({ create: { width: 24, height: 36, channels: 3, background: '#9055ff' } })
    .jpeg()
    .toBuffer()
  return new Response(image, { headers: { 'content-type': 'image/jpeg' } })
}

test('Link TikTok rút gọn dùng ảnh oEmbed của video, không gửi thông tin chia sẻ', async () => {
  const calls = []
  const picture = await fetchCover('https://vt.tiktok.com/Zxy1234/?track=1', async (url, options) => {
    calls.push([url, options.redirect])
    if (calls.length === 1)
      return Response.redirect('https://www.tiktok.com/@lovia/video/1234567890123456789?token=1')
    if (calls.length === 2) return Response.json({ thumbnail_url: 'https://p16.tiktokcdn.com/photo.jpg' })
    return testImage()
  })
  assert.equal((await sharp(picture).metadata()).format, 'webp')
  assert.deepEqual(calls, [
    ['https://vt.tiktok.com/Zxy1234/', 'manual'],
    [
      'https://www.tiktok.com/oembed?url=https%3A%2F%2Fwww.tiktok.com%2F%40lovia%2Fvideo%2F1234567890123456789',
      'manual',
    ],
    ['https://p16.tiktokcdn.com/photo.jpg', 'manual'],
  ])
})

test('Bỏ qua ảnh bị lỗi và chặn chuyển hướng ra ngoài nền tảng hoặc CDN', async () => {
  for (const response of [
    Response.redirect('https://example.org/'),
    new Response('<meta content="https://ibyteimg.com.example.org/fake.jpg" property="og:image">'),
    new Response('<meta property="og:image" content="https://127.0.0.1/x">'),
    new Response('Không có ảnh'),
  ]) {
    let calls = 0
    const image = await fetchCover('https://www.capcut.com/tv2/Zsample123/', async () => {
      calls++
      return response
    })
    assert.equal(calls, 1)
    assert.equal(image, null)
  }
})

test('Chỉ nhận URL mẫu hoặc video và bỏ tham số theo dõi', async () => {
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
        if (url === link)
          return new Response('<meta property="og:image" content="https://p16.ibyteimg.com/art.jpg">')
        if (url === 'https://p16.ibyteimg.com/art.jpg') return testImage()
        return new Response('', { status: opts.method === 'HEAD' ? 200 : 404 })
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
    assert.deepEqual(calls.splice(0), [
      [link, 'GET'],
      ['https://p16.ibyteimg.com/art.jpg', 'GET'],
      [parseShare(first.url).url, 'GET'],
      [tt, 'GET'],
    ])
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
    assert.equal(list[0].thumbnail_url, null)
    const path = list.find((row) => row.url === link).thumbnail_url
    assert.match(path, /^\/api\/template-covers\/[a-f0-9]{64}\.webp$/)
    const response = await fetch(new URL(path, url))
    assert.equal(response.headers.get('content-type'), 'image/webp')
    assert.equal((await sharp(await response.arrayBuffer()).metadata()).format, 'webp')
    assert.equal(calls.length, 1)
    const matches = await search('xanh truc')
    assert.deepEqual(matches.shared, [{ label: 'Trúc Xanh 7396', url: link, source: 'CapCut' }])
  })
})
