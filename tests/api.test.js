import { highlight, songs } from '../shared/music.js'
import { extract } from '../web/audio.js'
import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { spawnSync } from 'node:child_process'
import { setTimeout as wait } from 'node:timers/promises'
import ffmpeg from 'ffmpeg-static'
import sharp from 'sharp'
import { createApp } from '../server/app.js'
import { utimesSync } from 'node:fs'

test('Nhập bài 15 sau đoạn im lặng dài, kiểm tra âm thanh thực sau khi cắt', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lovia-inbox-'))
  const file = join(dir, 'Ba Đừng Nhậu Nữa - Woni.wav')
  const generated = spawnSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=443:duration=60',
      '-af',
      'adelay=60000:all=1',
      file,
    ],
    { windowsHide: true }
  )
  assert.equal(generated.status, 0)
  const old = new Date(Date.now() - 30000)
  utimesSync(file, old, old)
  const imported = spawnSync(process.execPath, [join(process.cwd(), 'scripts', 'import-music.js'), dir], {
    cwd: dir,
    windowsHide: true,
  })
  assert.equal(imported.status, 0, imported.stdout.toString())
  const { user } = await setup(t, { env: { MUSIC_DIR: join(dir, 'music') } })
  const row = (await (await user('/music')).json()).find((s) => s.id === '15')
  assert.ok(row.ready && row.start > 55 && row.seconds <= 50)
  const audio = Buffer.from(await (await user('/music/15')).arrayBuffer())
  const decoded = spawnSync(
    ffmpeg,
    ['-v', 'error', '-i', 'pipe:0', '-f', 's16le', '-ar', '8000', '-ac', '1', 'pipe:1'],
    { input: audio, windowsHide: true }
  )
  assert.equal(decoded.status, 0)
  assert.ok(decoded.stdout.some((v) => v > 0))
})

async function setup(t, config = {}) {
  const root = mkdtempSync(join(tmpdir(), 'lovia-test-'))
  const { app, close } = createApp({ root, env: {}, ...config })
  const listener = app.listen(0, '127.0.0.1')
  await once(listener, 'listening')
  t.after(async () => {
    await new Promise((done) => listener.close(done))
    close()
    assert.deepEqual(readdirSync(join(root, 'uploads')), [])
  })
  const request = (url, opts) => fetch('http://127.0.0.1:' + listener.address().port + '/api' + url, opts)
  const me = await request('/me')
  const cookie = me.headers.get('set-cookie').split(';')[0]
  const user = (url, method = 'GET', body) => request(url, { method, body, headers: { cookie } })
  return { user, request }
}

test('Nền dự phòng chỉ lấy ô PNG hợp lệ, không trả khóa Geoapify cho trình duyệt', async (t) => {
  const key = 'private-test-key'
  const calls = []
  const { request } = await setup(t, {
    env: { GEOAPIFY_API_KEY: key },
    request: async (url) => {
      calls.push(url)
      if (calls.length > 1) throw new Error(url)
      return new Response('tile', { headers: { 'Content-Type': 'image/png' } })
    },
  })
  for (const path of ['20/1/2', '2/4/0', '2/0/4', '3/-1/2', '3/1/a'])
    assert.equal((await request('/map-tiles/' + path + '.png')).status, 400)
  assert.equal(calls.length, 0)
  const image = await request('/map-tiles/2/1/2.png?apiKey=other')
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('content-type'), 'image/png')
  assert.equal(await image.text(), 'tile')
  assert.deepEqual(calls, ['https://maps.geoapify.com/v1/tile/osm-bright/2/1/2.png?apiKey=' + key])
  const failure = await request('/map-tiles/2/1/2.png')
  assert.equal(failure.status, 502)
  assert.ok(!(await failure.text()).includes(key))
})

test('Tìm clip TikTok theo chủ đề, tên nhạc và đường dẫn, giữ nguyên ID dài', async (t) => {
  const { user } = await setup(t)
  const result = await (await user('/tiktok?q=giut%20giut')).json()
  assert.ok(result.clips.some((c) => c.id === '7467857151462067463'))
  assert.ok(result.clips.every((c) => !('style' in c)))
  assert.equal(result.source, 'selection')
  const url = 'https://www.tiktok.com/@hp0202mix/video/7467857151462067463'
  const direct = await (await user('/tiktok?q=' + encodeURIComponent(url))).json()
  assert.equal(direct.clips[0].url, url)
  assert.ok(direct.clips[0].player.includes('7467857151462067463'))
  const song = await (await user('/templates?q=thanh%20do')).json()
  assert.ok(song.templates.every((t) => t.url && !t.songId))
  assert.equal((await user('/tiktok?q=')).status, 400)
  assert.ok((await (await user('/templates?category=fresh')).json()).templates.every((t) => t.url))
})

test('Brave giữ khóa ở máy chủ, bỏ link lạ và dùng danh mục khi dịch vụ bận', async (t) => {
  const url = 'https://www.tiktok.com/@test/video/7716456584515161377'
  let ok = true
  const { user } = await setup(t, {
    env: { BRAVE_SEARCH_API_KEY: 'private' },
    request: async (u, opts) => {
      assert.match(u.searchParams.get('q'), /site:tiktok.com chill/)
      assert.equal(opts.headers['X-Subscription-Token'], 'private')
      return ok
        ? Response.json({
            results: [
              { url, title: 'Chia đôi photobooth' },
              { url, title: 'Photobooth' },
              { url: url.replace('1377', '1400'), title: 'Thử trend #AIVideo' },
              { url: url.replace('tiktok.com', 'tiktok.com.example.com') },
            ],
          })
        : new Response('', { status: 429 })
    },
  })
  const result = await (await user('/tiktok?q=chill')).json()
  assert.equal(result.source, 'brave')
  assert.equal(result.clips.length, 1)
  assert.equal(result.clips[0].url, url)
  assert.ok(!('style' in result.clips[0]))
  ok = false
  assert.equal((await (await user('/tiktok?q=chill')).json()).source, 'fallback')
})

test('Gợi ý đoạn mạnh, chỉ trích tối đa 50 giây và không vượt cuối bản thu', () => {
  const pcm = new Float32Array(80 * 44100)
  pcm.fill(0.01)
  pcm.fill(0.85, 15 * 44100, 65 * 44100)
  const start = highlight(pcm, 44100, 72)
  assert.equal(start, 15)
  const recording = {
    length: pcm.length,
    numberOfChannels: 1,
    sampleRate: 44100,
    getChannelData: () => pcm,
  }
  assert.equal(extract(recording, { start, length: 50 }).size, 50 * 44100 * 2 + 44)
  assert.equal(extract(recording, { start: 79, length: 5 }).size, 44100 * 2 + 44)
})

test('Từng đoạn MP3 có cùng nội dung khi nghe và tải, hỗ trợ Range trên điện thoại', async (t) => {
  const dir = join(process.cwd(), 'server', 'music-previews')
  const { request } = await setup(t, { env: { MUSIC_DIR: dir } })
  const library = await (await request('/music')).json()
  assert.equal(library.length, songs.length)
  const index = JSON.parse(readFileSync(join(dir, 'highlights', 'index.json')))
  assert.ok(Object.keys(index).length)
  for (const song of library) {
    const url = '/music/' + song.id
    if (!index[song.id]) {
      assert.equal(song.ready, false)
      assert.equal((await request(url + '?download=1')).status, 404)
      continue
    }
    assert.equal(index[song.id].title, song.title)
    assert.ok(song.ready && song.seconds > 0 && song.seconds <= 50)
    const file = readFileSync(join(dir, 'highlights', song.id + '.mp3'))
    const range = await request(url, { headers: { Range: 'bytes=0-1' } })
    assert.equal(range.status, 206)
    assert.equal(range.headers.get('content-range'), 'bytes 0-1/' + file.length)
    assert.deepEqual(Buffer.from(await range.arrayBuffer()), file.subarray(0, 2))
    for (const download of [false, true]) {
      const response = await request(url + (download ? '?download=1' : ''))
      assert.equal(response.status, 200)
      assert.equal(response.headers.get('content-type'), 'audio/mpeg')
      const disposition = response.headers.get('content-disposition')
      if (download) {
        assert.match(disposition, /^attachment;/)
        assert.ok(decodeURIComponent(disposition).includes(song.id + ' - ' + song.title + '.mp3'))
      } else assert.equal(disposition, null)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()), file)
    }
  }
})

test('Kho 28 bài chỉ công bố tệp có sẵn, gửi đoạn MP3 tối đa 50 giây', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lovia-music-'))
  const generated = spawnSync(
    ffmpeg,
    ['-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=65', join(dir, '01.wav')],
    { windowsHide: true }
  )
  assert.equal(generated.status, 0)
  const { user } = await setup(t, { env: { MUSIC_DIR: dir } })
  const library = await (await user('/music')).json()
  assert.equal(songs.length, 28)
  assert.equal(library.length, 28)
  assert.deepEqual(
    library.filter((s) => s.ready).map((s) => s.id),
    ['01']
  )
  assert.equal((await user('/music/02')).status, 404)
  const audio = await user('/music/01')
  assert.equal(audio.status, 200)
  const decoded = spawnSync(
    ffmpeg,
    ['-v', 'error', '-i', 'pipe:0', '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'],
    { input: Buffer.from(await audio.arrayBuffer()), windowsHide: true }
  )
  assert.equal(decoded.status, 0)
  assert.ok(Math.abs(decoded.stdout.length / 16000 - 50) < 0.1)
})

test('Một thư mục dữ liệu chỉ có một tiến trình xử lý và có thể mở lại khi dừng', () => {
  const root = mkdtempSync(join(tmpdir(), 'lovia-test-'))
  const first = createApp({ root })
  try {
    assert.throws(() => createApp({ root }), /Lovia đang chạy/)
  } finally {
    first.close()
  }
  createApp({ root }).close()
})

test('Tìm không dấu và tách mục yêu thích theo phiên', async (t) => {
  const { user, request } = await setup(t)
  const list = await (await user('/templates')).json()
  const id = list.weekly.items[0].id
  assert.ok(!list.templates)
  assert.equal((await user('/favorites/sunset', 'PUT')).status, 404)
  const path = '/favorites/' + id
  assert.equal((await user(path, 'PUT')).status, 204)
  await user(path, 'PUT')
  assert.deepEqual((await (await user('/me')).json()).favorites, [id])
  assert.deepEqual((await (await request('/me')).json()).favorites, [])
  assert.equal(
    (await request(path, { method: 'DELETE', headers: { origin: 'https://other.example' } })).status,
    403
  )
  assert.equal((await user(path, 'DELETE')).status, 204)
  assert.equal((await user('/places?q=cafe')).status, 503)
})

test('Google Places dùng khóa máy chủ, chỉ lấy bình luận khi người dùng chọn địa điểm', async (t) => {
  const calls = []
  const place = {
    id: 'sample',
    displayName: { text: 'Quán mẫu' },
    rating: 4.5,
    userRatingCount: 19,
    reviews: [
      { authorAttribution: { displayName: 'Người viết' }, text: { text: 'Đánh giá mẫu' }, rating: 5 },
    ],
  }
  const { user } = await setup(t, {
    env: { GOOGLE_PLACES_API_KEY: 'server-secret' },
    request: async (url, opts) => {
      calls.push({ url, ...opts })
      return Response.json(opts.method === 'GET' ? place : { places: [place] })
    },
  })
  assert.equal((await user('/me')).status, 200)
  assert.ok(!(await (await user('/me')).text()).includes('server-secret'))
  assert.equal((await (await user('/places?q=cafe')).json())[0].count, 19)
  assert.equal(calls[0].headers['X-Goog-Api-Key'], 'server-secret')
  assert.equal(JSON.parse(calls[0].body).textQuery, 'cafe')
  assert.ok(!calls[0].headers['X-Goog-FieldMask'].includes('reviews'))
  const details = await (await user('/places/sample')).json()
  assert.equal(details.rating, 4.5)
  assert.equal(details.reviews[0].author, 'Người viết')
  assert.match(calls[1].headers['X-Goog-FieldMask'], /reviews/)
  assert.equal((await user('/places/a%2Fb')).status, 400)
})

function postJson(request, path, body) {
  return request(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
}

test('Gợi ý địa chỉ Việt Nam và giới hạn tìm kiếm theo vùng chọn hoặc vùng gõ tay', async (t) => {
  const calls = []
  const viewport = {
    low: { latitude: 10.73, longitude: 106.65 },
    high: { latitude: 10.77, longitude: 106.69 },
  }
  const { user, request } = await setup(t, {
    env: { GOOGLE_PLACES_API_KEY: 'private' },
    request: async (url, options) => {
      const body = options.body ? JSON.parse(options.body) : null
      calls.push({ url, body, headers: options.headers })
      if (url.endsWith(':autocomplete'))
        return Response.json({
          suggestions: [
            { placePrediction: { placeId: 'district5', text: { text: 'Quận 5, TP.HCM' } } },
            { queryPrediction: {} },
          ],
        })
      if (options.method === 'GET') return Response.json({ viewport })
      if (!body.locationRestriction)
        return Response.json({ places: body.textQuery === 'unknown' ? [] : [{ viewport }] })
      return Response.json({
        places: [{ id: 'p1', displayName: { text: 'Cà phê' }, rating: 4.7, userRatingCount: 237 }],
      })
    },
  })
  const rows = await (await postJson(request, '/places/suggest', { kind: 'area', input: 'quan 5' })).json()
  assert.deepEqual(rows, [{ id: 'district5', text: 'Quận 5, TP.HCM' }])
  assert.deepEqual(calls[0].body.includedPrimaryTypes, ['(regions)'])
  assert.deepEqual(calls[0].body.includedRegionCodes, ['vn'])
  await postJson(request, '/places/suggest', { kind: 'origin', input: 'Đường số 2' })
  assert.equal(calls[1].body.includedPrimaryTypes, undefined)
  assert.ok(!calls[1].url.includes('Đường'))
  const result = await (
    await user('/places?' + new URLSearchParams({ area: 'Quận 5, TP.HCM', areaId: 'district5', q: 'cafe' }))
  ).json()
  assert.equal(result[0].count, 237)
  assert.match(calls[2].url, /places\/district5\?/)
  assert.equal(calls[2].headers['X-Goog-FieldMask'], 'viewport')
  assert.equal(calls[3].body.pageSize, 12)
  assert.equal(calls[3].body.textQuery, 'cafe, Quận 5, TP.HCM')
  assert.deepEqual(calls[3].body.locationRestriction, { rectangle: viewport })
  assert.equal((await user('/places?q=ca%20phe&area=thu%20dau%20mot')).status, 200)
  assert.equal(calls[4].body.textQuery, 'thu dau mot')
  assert.deepEqual(calls[5].body.locationRestriction, { rectangle: viewport })
  assert.equal((await user('/places?q=abc&area=unknown')).status, 422)
  assert.equal((await user('/places?q=abc&area=abc&areaId=a%2Fb')).status, 400)
  assert.equal((await postJson(request, '/places/suggest', { kind: 'guess', input: 'Q5' })).status, 400)
})

test('Hai tuyến độc lập, giữ bí mật khóa, xử lý địa chỉ trùng, lỗi một phần và kiểm tra đầu vào', async (t) => {
  const calls = []
  const { user, request } = await setup(t, {
    env: { GOOGLE_ROUTES_API_KEY: 'private-route-key' },
    request: async (url, opts) => {
      const body = JSON.parse(opts.body)
      calls.push({ url, body, headers: opts.headers })
      if (body.origin.address === 'không có đường') return Response.json({ routes: [] })
      if (body.origin.address === 'hết hạn mức') return new Response('', { status: 429 })
      return Response.json({
        routes: [{ distanceMeters: 4200, duration: '916.4s', polyline: { encodedPolyline: 'xyz' } }],
      })
    },
  })
  const config = await (await user('/me')).json()
  assert.equal(config.routesEnabled, true)
  assert.ok(!JSON.stringify(config).includes('private-route-key'))
  const first = { id: 'a', mode: 'TWO_WHEELER', placeId: 'fromA' }
  const second = { id: 'b', mode: 'WALK', address: 'Nhà riêng, Bình Dương' }
  const post = (origins, destinationId = 'destination') =>
    postJson(request, '/routes', { destinationId, origins })
  const response = await post([first, second])
  assert.match(response.headers.get('Cache-Control'), /no-store/)
  const routes = await response.json()
  assert.deepEqual(routes, [
    { id: 'a', distanceMeters: 4200, durationSeconds: 916, encodedPolyline: 'xyz' },
    { id: 'b', distanceMeters: 4200, durationSeconds: 916, encodedPolyline: 'xyz' },
  ])
  assert.equal(calls.length, 2)
  assert.equal(calls[0].headers['X-Goog-Api-Key'], 'private-route-key')
  assert.equal(calls[1].url, 'https://routes.googleapis.com/directions/v2:computeRoutes')
  assert.deepEqual(calls[0].body.origin, { placeId: 'fromA' })
  assert.deepEqual(calls[1].body.origin, { address: second.address })
  assert.equal(calls[0].body.travelMode, 'TWO_WHEELER')
  assert.equal(calls[1].body.travelMode, 'WALK')
  assert.deepEqual(calls[1].body.destination, { placeId: 'destination' })
  assert.equal((await (await post([first, { ...first, id: 'b', mode: 'DRIVE' }])).json()).length, 2)
  assert.equal((await (await post([second])).json())[0].id, 'b')
  for (const address of ['không có đường', 'hết hạn mức']) {
    const partial = await (await post([first, { ...second, address }])).json()
    assert.equal(partial[0].distanceMeters, 4200)
    assert.ok(partial[1].error)
  }
  const count = calls.length
  for (const bad of [
    [],
    [first, first],
    [first, second, first],
    [null],
    [first, { ...second, mode: 'invalid' }],
    [{ ...second, address: ' ' }],
    [{ ...first, placeId: 'a/b' }],
  ]) {
    assert.equal((await post(bad)).status, 400)
  }
  assert.equal((await post([first], '../dest')).status, 400)
  assert.equal(
    (
      await request('/routes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{"address":"secret"',
      })
    ).status,
    400
  )
  assert.equal(calls.length, count)
  const noKey = await setup(t)
  assert.equal(
    (await postJson(noKey.request, '/routes', { origins: [first], destinationId: 'abc' })).status,
    503
  )
})

test('Mở rộng địa điểm, bỏ trùng và phân biệt kết quả tương tự', async (t) => {
  const point = (i, name) => ({
    geometry: { coordinates: [106.67 + i * 0.015, 10.75] },
    properties: { name, place_id: 'p' + i, country_code: 'vn' },
  })
  const { user } = await setup(t, {
    env: { GEOAPIFY_API_KEY: 'test' },
    request: async (url) => {
      const p = new URL(url).searchParams
      const kind = p.get('categories')
      const label = p.get('name') || p.get('text')
      const rows = (name) => [1, 0, 1, 2, 3, 4, 5, 6].map((i) => point(i, name + ' ' + i))
      let features = []
      if (kind === 'accommodation.hotel')
        features = p.get('filter').startsWith('rect:') ? [point(0, 'Hotel 0')] : rows('Hotel')
      if (label === 'homestay')
        features = [point(0, 'Hạ Homestay'), point(1, 'Home Stay An Nhiên'), point(2, 'Home decor')]
      if (kind?.includes('guest_house')) features = rows('Nhà khách')
      if (label === 'BBQ') features = rows('BBQ')
      if (label === 'quán nướng') features = [point(0, 'Bún thịt nướng')]
      if (label === 'Lẩu') features = rows('Lẩu')
      if (label === 'hotpot') return new Response('', { status: 429 })
      return Response.json({ features })
    },
  })
  const search = async (q) =>
    await (
      await user('/places?' + new URLSearchParams({ q, areaId: 'box:106.66,10.74,106.68,10.76' }))
    ).json()
  for (const q of ['hotel', 'khách sạn', 'QUAN NUONG', 'quán lẩu', 'hot pot', 'home stay']) {
    const rows = await search(q)
    assert.equal(rows.length, 5, q)
    assert.equal(new Set(rows.map((p) => p.id)).size, 5)
    assert.equal(rows[0].expandedKm, undefined)
    assert.ok(rows[1].expandedKm > 0)
    assert.ok(!rows.some((p) => p.name === 'Bún thịt nướng'))
  }
  const home = await search('Homestay')
  assert.equal(home.filter((p) => p.alternative).length, 3)
  assert.equal(home[0].name, 'Hạ Homestay')
})

test('TikTok địa điểm kiểm tra tên, chi nhánh và nguồn liên kết', async (t) => {
  const url = 'https://www.tiktok.com/@review/video/7716456584515161377'
  const { request } = await setup(t, {
    env: { BRAVE_SEARCH_API_KEY: 'test' },
    request: async (u) => {
      assert.match(u.searchParams.get('q'), /review G9 Homestay Nguyễn Trãi/)
      const title = 'Review G9 Homestay ở Nguyễn Trãi'
      return Response.json({
        results: [
          { title, url },
          { title, url: url + '?tracking=1' },
          { title, url: url.replace('tiktok.com', 'tiktok.com.example.org') },
          { title: 'Review G9 Homestay Bùi Viện', url: url.replace('1377', '1378') },
          { title: 'Khách sạn khác tại Nguyễn Trãi', url: url.replace('1377', '1379') },
        ],
      })
    },
  })
  const res = await postJson(request, '/places/videos', {
    name: 'G9 Homestay',
    address: 'Đường Nguyễn Trãi, Thành phố Hồ Chí Minh, Việt Nam',
  })
  assert.deepEqual(await res.json(), [url])
})

test('Cà phê Cao Lãnh giữ tên dạng số và bỏ qua từng bản ghi hỏng', async (t) => {
  const names = [494, 'Cà phê A', 'Cà phê B', 'Cà phê C', 'Cà phê D', 0]
  const point = (name, i) => ({
    geometry: { coordinates: [105.63 + i * 0.001, 10.45] },
    properties: { name, place_id: 'cafe' + i, distance: 10 + i, address_line2: 'Cao Lãnh' },
  })
  const features = [
    point({ invalid: true }, 7),
    { ...point('Thiếu tọa độ', 8), geometry: null },
    ...names.map(point),
  ]
  const { request } = await setup(t, {
    env: { GEOAPIFY_API_KEY: 'test' },
    request: async () => Response.json({ features }),
  })
  const query = new URLSearchParams({
    q: 'cà phê',
    area: 'Cao Lãnh, Tỉnh Đồng Tháp, Việt Nam',
    areaId: 'box:105.60,10.42,105.66,10.48:caolanh',
    view: 'map',
  })
  const response = await request('/places?' + query)
  assert.equal(response.status, 200)
  const { places } = await response.json()
  assert.deepEqual(
    places.map((p) => p.name),
    names.map(String)
  )
  const nearby = await postJson(request, '/places/nearby', {
    latitude: 10.45,
    longitude: 105.63,
    radius: 50,
  })
  assert.equal((await nearby.json()).name, '494')
})

test('Bản đồ trả về phạm vi khi trống, tìm theo loại hoặc tên và nhận diện điểm chạm', async (t) => {
  const calls = []
  const point = (name, distance) => ({
    geometry: { coordinates: [106.67, 10.75] },
    properties: { name, distance, place_id: 'p' + distance },
  })
  const { request } = await setup(t, {
    env: { GEOAPIFY_API_KEY: 'test' },
    request: async (url) => {
      const { pathname, searchParams: p } = new URL(url)
      calls.push(p)
      const filter = p.get('filter') || ''
      if (filter.startsWith('place:')) return new Response(null, { status: 400 })
      let features = []
      if (filter.startsWith('circle:')) features = [point('Xa', 55), point('Gần', 21)]
      else if (pathname.endsWith('/reverse'))
        features = [{ properties: { formatted: 'Đường Nguyễn Trãi' } }]
      else if (p.get('categories') === 'catering.cafe') features = [point('Cà phê', 10)]
      else if (p.get('text') === 'Công viên Tao Đàn') features = [point('Công viên Tao Đàn', 5)]
      else if (p.get('text') === 'Highlands Coffee')
        features = [point('Pallet Coffee', 11), point('Highlands', 12)]
      else if (p.get('text') === 'Quận Bình Thạnh')
        features = ['Bệnh viện Quận Bình Thạnh', 'Quận Bình Thạnh'].map((formatted) => ({
          ...point(formatted, 1),
          properties: { result_type: 'amenity', formatted },
        }))
      return Response.json({ features })
    },
  })
  const places = async (q) =>
    (
      await request(
        '/places?' + new URLSearchParams({ q, areaId: 'box:106.66,10.74,106.68,10.76:ward', view: 'map' })
      )
    ).json()
  assert.equal((await places('Quán  café đẹp')).places[0].name, 'Cà phê')
  assert.equal(calls[0].get('filter'), 'place:ward')
  assert.equal(calls[1].get('filter'), 'rect:106.66,10.74,106.68,10.76')
  assert.equal((await places('Công viên Tao Đàn')).places[0].name, 'Công viên Tao Đàn')
  assert.deepEqual(
    (await places('Highlands Coffee')).places.map((p) => p.name),
    ['Highlands']
  )
  const suggested = await postJson(request, '/places/suggest', { kind: 'area', input: 'binh thanh' })
  assert.deepEqual(
    (await suggested.json()).map((r) => r.text),
    ['Quận Bình Thạnh']
  )
  assert.deepEqual(await places('XYZ'), { bounds: [106.66, 10.74, 106.68, 10.76], places: [] })
  const loc = { latitude: 10.75, longitude: 106.67 }
  const tap = (radius) => postJson(request, '/places/nearby', { ...loc, radius })
  assert.equal((await tap(5000)).status, 400)
  assert.equal((await postJson(request, '/places/nearby', { radius: 20 })).status, 400)
  const nearest = await (await tap(60)).json()
  assert.equal(calls.at(-1).get('filter'), 'circle:106.67,10.75,60')
  assert.equal(nearest.name, 'Gần')
  assert.equal(nearest.distance, 21)
  const exact = await (await tap(15)).json()
  assert.ok(exact.pin)
  assert.deepEqual(exact.location, loc)
  assert.equal(exact.address, 'Đường Nguyễn Trãi')
})

test('Geoapify giới hạn quận, không lộ khóa, vẽ 2 tuyến và tách quyền chỉnh sửa đánh giá', async (t) => {
  const calls = []
  const { request, user } = await setup(t, {
    env: { GEOAPIFY_API_KEY: 'api-private' },
    request: async (url) => {
      const u = new URL(url)
      assert.equal(u.searchParams.get('apiKey'), 'api-private')
      calls.push(u)
      const poi = {
        geometry: { coordinates: [106.67, 10.75] },
        properties: { name: 'Góc nhỏ', place_id: 'cafe', formatted: 'Góc nhỏ, Quận 5' },
      }
      if (u.pathname === '/v2/places')
        return Response.json({ features: [poi, { ...poi, geometry: { coordinates: [106.83, 10.78] } }] })
      if (u.pathname === '/v1/routing')
        return Response.json({
          features: [
            {
              properties: { distance: 3800, time: 500 },
              geometry: {
                type: 'MultiLineString',
                coordinates: [
                  [
                    [106.68, 10.76],
                    [106.67, 10.75],
                  ],
                ],
              },
            },
          ],
        })
      return Response.json({
        features: [
          { ...poi, properties: { formatted: 'Quân Sự, TP. Hồ Chí Minh', result_type: 'street' } },
          {
            ...poi,
            bbox: [106.66, 10.74, 106.68, 10.76],
            properties: { formatted: 'Quận 5, Thành phố Hồ Chí Minh', result_type: 'amenity' },
          },
        ],
      })
    },
  })
  const me = await (await user('/me')).json()
  assert.equal(me.mapProvider, 'geoapify')
  assert.ok(!JSON.stringify(me).includes('api-private'))
  const areas = await (await postJson(request, '/places/suggest', { kind: 'area', input: 'quan 5' })).json()
  assert.equal(areas.length, 1)
  const query =
    '/places?' + new URLSearchParams({ q: 'Cà phê sân vườn', area: 'quận 5', areaId: areas[0].id })
  const results = await (await user(query)).json()
  assert.equal(results.length, 1)
  assert.equal(calls.at(-1).searchParams.get('categories'), 'catering.cafe')
  assert.equal(calls.at(-2).searchParams.get('filter'), 'rect:106.66,10.74,106.68,10.76')
  assert.match(calls.at(-1).searchParams.get('filter'), /^circle:/)
  const place = results[0],
    path = '/places/' + place.id
  const dest = { destinationId: place.id, destination: place.location }
  const origins = [
    { id: 'a', location: { latitude: 10.76, longitude: 106.68 }, mode: 'TWO_WHEELER' },
    { id: 'b', address: 'Công viên', mode: 'WALK' },
  ]
  const routes = await (await postJson(request, '/routes', { ...dest, origins })).json()
  assert.deepEqual(routes[0].path, [
    [10.76, 106.68],
    [10.75, 106.67],
  ])
  assert.equal(routes[1].distanceMeters, 0)
  const routing = () => calls.filter((c) => c.pathname === '/v1/routing').map((c) => c.searchParams)
  assert.equal(routing()[0].get('mode'), 'motorcycle')
  assert.equal(routing()[0].get('traffic'), 'approximated')
  assert.equal(routes[0].traffic, 'approximated')
  assert.equal(routes[0].durationSeconds, 500)
  assert.deepEqual(routes[0].originLocation, origins[0].location)
  assert.equal(routes[1].durationSeconds, 0)
  const pair = ['DRIVE', 'WALK'].map((mode, i) => ({ ...origins[0], id: i ? 'b' : 'a', mode }))
  const mixed = await (await postJson(request, '/routes', { ...dest, origins: pair })).json()
  assert.equal(
    routing()
      .find((p) => p.get('mode') === 'drive')
      .get('traffic'),
    'approximated'
  )
  assert.equal(
    routing()
      .find((p) => p.get('mode') === 'walk')
      .has('traffic'),
    false
  )
  assert.equal(mixed[1].traffic, undefined)
  assert.equal((await postJson(request, '/routes', { ...dest, origins, destination: {} })).status, 400)
  const put = (rating) =>
    user(
      path + '/review',
      'PUT',
      new Blob([JSON.stringify({ rating, text: 'Yên tĩnh' })], { type: 'application/json' })
    )
  assert.equal((await put(6)).status, 400)
  assert.equal((await (await put(5)).json()).count, 1)
  assert.equal((await (await put(4)).json()).count, 1)
  const other = await (await request(path)).json()
  assert.equal(other.reviews[0].mine, false)
  assert.equal(other.reviews[0].owner, undefined)
  assert.equal((await (await request(path + '/review', { method: 'DELETE' })).json()).count, 1)
  assert.equal((await (await user(query)).json())[0].rating, 4)
  assert.equal((await (await user(path + '/review', 'DELETE')).json()).count, 0)
})

function form(transition = 'fade', music = 'piano') {
  const body = new FormData()
  for (const [k, v] of Object.entries({
    title: 'Mùa hè',
    seconds: 1,
    ratio: '9:16',
    motion: 'in',
    tone: 'natural',
    transition,
    music,
  }))
    body.append(k, v)
  return body
}

async function finish(user, id) {
  for (let i = 0; i < 300; i++) {
    const job = await (await user('/videos/' + id)).json()
    if (['ready', 'failed'].includes(job.status)) return job
    await wait(150)
  }
  throw new Error('Quá thời gian chờ video')
}

test('Video tham chiếu tách khỏi danh sách TikTok và chỉ dùng trong tác vụ xuất video', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'lovia-references-'))
  const source = spawnSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-i',
      'public/previews/rush.mp4',
      '-i',
      'public/piano.mp3',
      '-t',
      '8.8',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      join(dir, 'Mau 3.mp4'),
    ],
    { windowsHide: true }
  )
  assert.equal(source.status, 0)
  const { user, request } = await setup(t, { env: { CAPCUT_DIR: dir } })
  const home = await (await user('/tiktok')).json()
  assert.equal(home.source, 'selection')
  assert.ok(home.clips.length)
  assert.ok(
    home.clips.every((c) => c.url.startsWith('https://www.tiktok.com/') && !c.reference && !c.style)
  )
  const hits = await (await user('/tiktok?q=giut%20giut')).json()
  assert.ok(hits.clips.every((c) => c.url && !c.reference && !c.style))
  assert.equal((await user('/references/rain')).status, 404)
  assert.equal((await user('/references/constructor')).status, 404)
  assert.equal((await request('/references/rush', { headers: { Range: 'bytes=0-15' } })).status, 206)
  assert.equal((await user('/references/rush/poster')).headers.get('content-type'), 'image/jpeg')
  assert.equal((await user('/templates/rush/download')).status, 404)
  assert.equal((await user('/templates/__proto__/download')).status, 404)
  for (const id of ['unknown', 'rain', 'rush']) {
    const body = form('cut', 'reference')
    body.set('film', id)
    for (const pic of ['p14', 'p45'])
      body.append('photos', new Blob([readFileSync('public/covers/' + pic + '.webp')]), pic + '.webp')
    const result = await user('/videos', 'POST', body)
    if (id !== 'rush') {
      assert.equal(result.status, 400)
      continue
    }
    assert.equal(result.status, 202)
    const job = await finish(user, (await result.json()).id)
    assert.equal(job.status, 'ready', job.error)
    assert.equal(job.duration, 8.8)
    const mp4 = Buffer.from(await (await user('/videos/' + job.id + '/file')).arrayBuffer())
    const info = spawnSync(ffmpeg, ['-i', 'pipe:0', '-f', 'null', '-'], { input: mp4, windowsHide: true })
    assert.equal(info.status, 0)
    assert.match(info.stderr.toString(), /Video: h264.*720x1280.*30 fps/)
    assert.match(info.stderr.toString(), /Audio: aac/)
    assert.match(info.stderr.toString(), /Duration: 00:00:08\.80/)
  }
})

test('Từ chối tùy chọn sai và xử lý ảnh hỏng', async (t) => {
  const { user } = await setup(t)
  assert.equal((await user('/videos', 'POST', form('bogus'))).status, 400)
  const body = form()
  body.append('photos', new Blob(['not an image']), 'invalid.jpg')
  const job = await (await user('/videos', 'POST', body)).json()
  assert.equal((await finish(user, job.id)).status, 'failed')
  assert.equal((await user('/videos/' + job.id + '/file')).status, 409)
})

test('Ảnh đơn nằm ngang và 12 ảnh vuông đều xuất đúng kích thước', async (t) => {
  const { user } = await setup(t)
  for (const [count, ratio, size] of [
    [1, '16:9', '1280x720'],
    [12, '1:1', '960x960'],
  ]) {
    const body = form('fade', 'silent')
    body.set('ratio', ratio)
    body.set('motion', count === 1 ? 'fit' : 'out')
    body.set('tone', 'mono')
    const img = new Blob([readFileSync('public/covers/escape.webp')])
    for (let i = 0; i < count; i++) body.append('photos', img, 'photo.webp')
    const { id } = await (await user('/videos', 'POST', body)).json()
    const job = await finish(user, id)
    assert.equal(job.status, 'ready', job.error)
    const mp4 = Buffer.from(await (await user('/videos/' + id + '/file')).arrayBuffer())
    const info = spawnSync(ffmpeg, ['-i', 'pipe:0', '-f', 'null', '-'], {
      input: mp4,
      windowsHide: true,
    }).stderr.toString()
    assert.ok(info.includes(size))
    assert.ok(info.includes('Duration: 00:00:' + String(count).padStart(2, '0') + '.0'))
    await user('/videos/' + id, 'DELETE')
  }
})

test('Ghép 3 ảnh, chuyển cảnh, chữ và nhạc, xác minh H.264/AAC và quyền truy cập', async (t) => {
  const { user, request } = await setup(t)
  const png = await sharp({ create: { width: 720, height: 1280, channels: 4, background: '#00000000' } })
    .png()
    .toBuffer()
  for (const transition of ['fade', 'cut', 'slideleft', 'wipeleft']) {
    const body = form(
      transition,
      transition === 'cut' ? 'silent' : transition === 'slideleft' ? 'custom' : 'piano'
    )
    if (transition === 'cut') body.set('motion', 'shake')
    if (transition === 'wipeleft') body.set('motion', 'bounce')
    if (transition === 'slideleft')
      body.append('audio', new Blob([readFileSync('public/piano.mp3')]), 'music.mp3')
    if (transition === 'fade') body.append('overlay', new Blob([png]), 'caption.png')
    for (const id of ['sunset', 'escape', 'bloom'])
      body.append('photos', new Blob([readFileSync('public/covers/' + id + '.webp')]), id + '.webp')
    const res = await user('/videos', 'POST', body)
    assert.equal(res.status, 202)
    const { id } = await res.json()
    const job = await finish(user, id)
    assert.equal(job.status, 'ready', job.error)
    const file = '/videos/' + id + '/file'
    assert.equal((await request(file)).status, 404)
    const mp4 = Buffer.from(await (await user(file)).arrayBuffer())
    const decoded = spawnSync(ffmpeg, ['-i', 'pipe:0', '-f', 'null', '-'], {
      input: mp4,
      windowsHide: true,
    })
    const log = decoded.stderr.toString()
    assert.equal(decoded.status, 0, log)
    assert.match(log, /Duration: 00:00:03\.0/)
    assert.match(log, /Video: h264.*720x1280/)
    if (transition !== 'cut') assert.match(log, /Audio: aac/)
    else assert.doesNotMatch(log, /Audio:/)
    assert.equal((await user('/videos/' + id, 'DELETE')).status, 204)
    assert.equal((await user(file)).status, 404)
  }
})
