import test from 'node:test'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createApp } from '../server/app.js'
import { resolveMapLink } from '../server/map-links.js'
import { discovery } from '../server/discovery.js'

test('Tô tượng lọc đúng hoạt động và tách khu vực Thủ Dầu Một khỏi TP.HCM', async () => {
  const geo = { search: async () => ({ places: [{ name: 'Trạm khí tượng' }, { name: 'Tượng đài' }] }) }
  const storage = {
    managedPlaces: true,
    savedPlaces: async () => [
      { name: 'Cà phê A', address: 'Thủ Dầu Một, Bình Dương', alias: 'phuong thu dau mot tp hcm' },
      { name: 'Cà phê B', address: 'Quận 1, TP. Hồ Chí Minh' },
    ],
    scores: async (places) => places,
  }
  const search = discovery(geo, storage)
  for (const area of ['TP. Hồ Chí Minh', 'Thành phố Hồ Chí Minh, Việt Nam']) {
    const result = await search({ area, q: 'Cà phê' })
    assert.deepEqual(
      result.places.map((p) => p.name),
      ['Cà phê B']
    )
  }
  for (const [area, city] of [
    ['Phường Thủ Dầu Một, Thành phố Hồ Chí Minh, Việt Nam', 'Thủ Dầu Một'],
    ['Cao Lãnh, Tỉnh Đồng Tháp, Việt Nam', 'Cao Lãnh'],
    ['TP.HCM', 'Hồ Chí Minh'],
  ]) {
    const result = await search({ area, q: 'Tô tượng' })
    assert.ok(result.places.length > 0)
    assert.ok(result.places.every((p) => p.address.includes(city)))
  }
  assert.deepEqual((await search({ area: 'Đà Nẵng', q: 'to tuong' })).places, [])
})

test('Google Maps dùng ghim thay cho tâm, kiểm tra từng bước chuyển hướng', async () => {
  const full =
    'https://www.google.com/maps/place/Qu%C3%A1n+Hoa/@10.4,106.11,12z/data=!3d10.776!4d106.692?entry=ttu'
  const result = await resolveMapLink(full)
  assert.deepEqual(result, {
    location: { latitude: 10.776, longitude: 106.692 },
    name: 'Quán Hoa',
    camera: false,
  })
  const short = 'https://maps.app.goo.gl/shortlink'
  const redirect = (location) => async () => new Response(null, { status: 302, headers: { location } })
  assert.deepEqual(await resolveMapLink(short, undefined, redirect(full)), result)
  assert.equal(
    (await resolveMapLink('https://goo.gl/maps/abc', undefined, redirect(full))).name,
    'Quán Hoa'
  )
  assert.equal((await resolveMapLink('https://maps.google.com/?q=10.6%2C106.7')).location.longitude, 106.7)
  assert.equal((await resolveMapLink('https://www.google.com.vn/maps/@10.77,106.66,17z')).camera, true)
  for (const url of [
    'https://google.com.example.org/maps',
    'http://maps.app.goo.gl/abc',
    'https://example.com/maps',
    'https://www.google.com:123/maps',
    'https://google.com/maps?q=95,233',
  ]) {
    await assert.rejects(resolveMapLink(url), { status: 400 })
    await assert.rejects(resolveMapLink(short, undefined, redirect(url)), { status: 400 })
  }
  await assert.rejects(resolveMapLink('https://google.com/maps/place/Hoa'), { status: 422 })
})

test('Tìm nội bộ, ưu tiên điểm giữa, chuyển sang Goong và lưu lại điểm theo phiên', async (t) => {
  const calls = []
  const root = mkdtempSync(join(tmpdir(), 'lovia-discovery-'))
  const request = async (url) => {
    const u = new URL(url)
    calls.push(u)
    const data = u.searchParams
    if (u.hostname === 'rsapi.goong.io') {
      assert.equal(data.get('api_key'), 'private-goong')
      if (u.pathname === '/Place/AutoComplete')
        return Response.json({ status: 'OK', predictions: [{ place_id: '1/a' }, { place_id: '1/a' }] })
      assert.equal(u.pathname, '/Place/Detail')
      return Response.json({
        result: {
          name: 'Xưởng Lá',
          formatted_address: 'Nguyễn Huệ',
          geometry: { location: { lat: 10.8, lng: 106.7 } },
        },
      })
    }
    if (u.pathname === '/v1/geocode/reverse')
      return Response.json({ features: [{ properties: { formatted: '12 Lê Lợi' } }] })
    if (data.get('text') === 'Vũng Tàu')
      return Response.json({
        features: [
          {
            geometry: { coordinates: [107.08, 10.35] },
            properties: { result_type: 'city', formatted: 'Vũng Tàu' },
          },
        ],
      })
    if (data.get('categories') === 'accommodation.hotel')
      return Response.json({
        features: [
          {
            geometry: { coordinates: [107.09, 10.35] },
            properties: { place_id: 'vt', name: 'Ocean View Hotel' },
          },
        ],
      })
    if (data.get('text') === 'điểm A')
      return Response.json({ features: [{ geometry: { coordinates: [106.6, 10.7] } }] })
    return Response.json({ features: [] })
  }
  const { app, close } = createApp({
    env: { GEOAPIFY_API_KEY: 'test-geo', GOONG_API_KEY: 'private-goong' },
    root,
    request,
  })
  const server = app.listen(0, '127.0.0.1')
  await once(server, 'listening')
  t.after(() => {
    server.close()
    close()
  })
  const base = 'http://127.0.0.1:' + server.address().port + '/api'
  const cookie = (await fetch(base + '/me')).headers.get('set-cookie').split(';')[0]
  const post = async (path, body, owner = cookie) => {
    const r = await fetch(base + '/places/' + path, {
      method: 'POST',
      body: JSON.stringify(body),
      headers: { 'content-type': 'application/json', cookie: owner },
    })
    assert.equal(r.status, 200)
    return r.json()
  }
  const workshops = await post('search', { q: 'Workshop thủ công' })
  assert.ok(workshops.places.length >= 5)
  assert.equal(calls.length, 0)
  const origins = [{ address: 'điểm A' }, { location: { latitude: 10.9, longitude: 106.8 } }]
  const nearby = await post('search', { q: 'Xưởng Lá', area: 'TP. Hồ Chí Minh', origins })
  assert.equal(nearby.source, 'goong')
  assert.ok(!JSON.stringify(nearby).includes('private-goong'))
  assert.ok(nearby.places[0].id.startsWith('geo_goong_'))
  const firstGoong = calls.findIndex((u) => u.hostname === 'rsapi.goong.io')
  assert.ok(firstGoong > 0)
  const center = calls[firstGoong].searchParams.get('location').split(',').map(Number)
  assert.ok(Math.abs(center[0] - 10.8) < 0.001 && Math.abs(center[1] - 106.7) < 0.001)
  assert.equal(calls[firstGoong - 1].hostname, 'api.geoapify.com')
  assert.equal(
    calls[firstGoong + 1].searchParams.get('sessiontoken'),
    calls[firstGoong].searchParams.get('sessiontoken')
  )
  calls.length = 0
  const hotel = await post('search', {
    q: 'khách sạn view đẹp tại  Vũng Tàu',
    area: 'TP. Hồ Chí Minh',
    origins,
  })
  assert.equal(calls[0].searchParams.get('text'), 'Vũng Tàu')
  assert.equal(hotel.places[0].name, 'Ocean View Hotel')
  assert.ok(calls.every((u) => u.hostname === 'api.geoapify.com'))
  const preview = await post('resolve-link', {
    link: 'https://www.google.com/maps/place/Xuong+La/data=!3d10.81!4d106.69',
  })
  assert.equal(preview.address, '12 Lê Lợi')
  const saved = await post('save', { ...preview, alias: 'Góc yên tĩnh' })
  assert.equal(saved.source, 'lovia')
  await post('save', { ...preview, alias: 'Góc yên tĩnh' })
  calls.length = 0
  for (const q of ['xuong la', 'goc yen tinh']) {
    const r = await post('search', { q, area: 'TP. Hồ Chí Minh', origins })
    assert.equal(r.places.length, 1)
    assert.equal(r.places[0].id, saved.id)
    assert.equal(calls.length, 0)
  }
  const other = await post('search', { q: 'Xuong La', origins }, '')
  assert.equal(other.source, 'goong')
})
