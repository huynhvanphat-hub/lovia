import assert from 'node:assert/strict'

// Exercise the production map lifecycle without sending visitors' addresses to Google.
function mapsFixture() {
  const state = (window.testMap = { count: 0, markers: [], lines: [], focus: [], fit: [] })
  class Map {
    constructor(node) {
      state.count++
      node.textContent = 'Bản đồ thử nghiệm'
    }
    panTo(position) {
      state.focus.push(position)
    }
    setZoom(level) {
      state.zoom = level
    }
    fitBounds(bounds) {
      state.fit.push(bounds.points)
    }
  }
  class LatLngBounds {
    points = []
    extend(point) {
      this.points.push(point)
    }
    isEmpty() {
      return !this.points.length
    }
    getCenter() {
      return this.points[0]
    }
    getSouthWest() {
      return this.points[0]
    }
    getNorthEast() {
      return { equals: () => this.points.length === 1 }
    }
  }
  class AdvancedMarkerElement extends EventTarget {
    constructor(options) {
      super()
      Object.assign(this, options)
      state.markers.push(this)
    }
    append(icon) {
      this.icon = icon
    }
  }
  class PinElement {
    constructor(options) {
      Object.assign(this, options)
    }
  }
  class Polyline {
    constructor(options) {
      Object.assign(this, options)
      state.lines.push(this)
    }
    setMap(value) {
      this.map = value
    }
  }
  const encoding = {
    decodePath: (value) => [
      { lat: value === 'blue' ? 10.754 : 10.768, lng: 106.66 },
      { lat: 10.75, lng: 106.68 },
    ],
  }
  window.google = {
    maps: {
      LatLngBounds,
      importLibrary: async () => ({ Map, Polyline, AdvancedMarkerElement, PinElement, encoding }),
    },
  }
  window.initLoviaMap()
}

export async function checkDateMap(page, click, snap) {
  await page.getByText('Địa điểm hẹn hò', { exact: true }).first().click()
  await click('Công viên')
  await snap('places')
  const link = await page.getByText('Tìm trên Google Maps').getAttribute('href')
  assert.equal(new URL(link).searchParams.get('query'), 'Công viên, TP. Hồ Chí Minh')
  const area = page.getByRole('combobox', { name: 'Khu vực muốn đến' })
  const a = page.getByRole('combobox', { name: 'Địa chỉ của bạn' })
  const b = page.getByRole('combobox', { name: 'Địa chỉ người ấy' })
  await area.fill('Thủ Dầu Một, Bình Dương')
  await click('Tìm kiếm')
  await a.fill('Nhà A')
  const out = await page.getByLabel('Chỉ đường cho bạn', { exact: true }).getAttribute('href')
  assert.equal(new URL(out).searchParams.get('origin'), 'Nhà A')
  assert.equal(new URL(out).searchParams.get('destination'), 'Công viên, Thủ Dầu Một, Bình Dương')
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      json: { ...(await response.json()), placesEnabled: true, routesEnabled: true, mapsKey: 'test' },
    })
  })
  await page.route('https://maps.googleapis.com/maps/api/js?**', (route) =>
    route.fulfill({
      body: '(' + mapsFixture.toString() + ')()',
      contentType: 'application/javascript',
    })
  )
  const rows = [
    { id: 'p1', name: 'Cà phê Hoa', address: 'Đường số 3, Quận 5', rating: 4.3, count: 800 },
    { id: 'p2', name: 'Cà phê Vườn Xanh', address: 'Đường số 2, Quận 5', rating: 4.8, count: 77 },
    { id: 'p3', name: 'Cà phê Nắng Chiều', address: 'Đường số 5, Quận 5', rating: 4.9, count: 33 },
    { id: 'p4', name: 'Tiệm cà phê mới', address: 'Đường số 6, Quận 5', count: 0 },
  ].map((row, i) => ({ ...row, location: { latitude: 10.75 + i / 100, longitude: 106.68 } }))
  let search,
    requests = []
  await page.route('**/api/places?*', (route) => {
    search = new URL(route.request().url()).searchParams
    return route.fulfill({ json: rows })
  })
  await page.route('**/api/places/suggest', (route) => {
    const input = route.request().postDataJSON()
    return route.fulfill({
      json:
        input.kind === 'area'
          ? [{ id: 'Q5', text: 'Quận 5, TP. Hồ Chí Minh' }]
          : [{ id: 'home', text: input.input + ', TP. Hồ Chí Minh' }],
    })
  })
  await page.route('**/api/places/p*', (route) => {
    const id = route.request().url().split('/').pop()
    return route.fulfill({
      json: {
        ...rows.find((p) => p.id === id),
        reviews: [{ author: 'Khách mẫu', text: 'Bình luận thử nghiệm', rating: 5, time: '2 ngày trước' }],
      },
    })
  })
  let failB = false
  await page.route('**/api/routes', async (route) => {
    const body = route.request().postDataJSON()
    requests.push(body)
    await route.fulfill({
      json: body.origins.map(({ id }) =>
        id === 'a'
          ? { id, distanceMeters: 4200, durationSeconds: 900, encodedPolyline: 'blue' }
          : failB
            ? { id, error: 'Lỗi tuyến B' }
            : { id, distanceMeters: 6800, durationSeconds: 1380, encodedPolyline: 'pink' }
      ),
    })
  })
  await page.reload()
  await area.fill('quan 5')
  await page.getByRole('option', { name: 'Quận 5, TP. Hồ Chí Minh' }).click()
  await a.fill('Địa chỉ A')
  await page.getByRole('option', { name: 'Địa chỉ A, TP. Hồ Chí Minh' }).waitFor()
  await a.press('ArrowDown')
  await a.press('Enter')
  await b.fill('Địa chỉ B')
  await page.getByLabel('Phương tiện của người ấy').selectOption('DRIVE')
  await click('Cà phê')
  const cards = page.locator('.place')
  await cards.first().waitFor()
  assert.equal(search.get('areaId'), 'Q5')
  assert.equal(search.get('q'), 'Cà phê')
  assert.equal(await cards.count(), 4)
  assert.ok((await cards.first().textContent()).includes('Nắng Chiều'))
  assert.ok(
    await page.evaluate(
      () =>
        document.querySelector('.map-panel').getBoundingClientRect().bottom <=
        document.querySelector('.places-list').getBoundingClientRect().top
    )
  )
  await page.getByLabel('Sắp xếp địa điểm').selectOption('count')
  assert.ok((await cards.first().textContent()).includes('Cà phê Hoa'))
  await page.getByLabel('Lọc theo số sao').selectOption('4.5')
  assert.equal(await cards.count(), 2)
  await cards.first().click()
  await page.getByText('Bình luận thử nghiệm').waitFor()
  await page.getByText('4,2 km · 15 phút').waitFor()
  await page.getByText('6,8 km · 23 phút').waitFor()
  await page.getByText(/Chênh lệch.*2,6 km/).waitFor()
  assert.equal(requests.length, 1)
  assert.equal(requests[0].destinationId, 'p2')
  assert.equal(requests[0].origins[0].placeId, 'home')
  assert.equal(requests[0].origins[1].mode, 'DRIVE')
  assert.equal(requests[0].origins[1].address, 'Địa chỉ B')
  assert.ok(
    (await page.locator('.details a.primary').getAttribute('href')).includes('destination_place_id=p2')
  )
  assert.equal(
    new URL(
      await page.getByLabel('Chỉ đường cho bạn', { exact: true }).getAttribute('href')
    ).searchParams.get('travelmode'),
    'two-wheeler'
  )
  await page.waitForFunction(() => window.testMap?.lines.filter((l) => l.map).length === 4)
  const check = await page.evaluate(() => ({
    colors: window.testMap.lines.filter((x) => x.map && x.zIndex > 1).map((x) => x.strokeColor),
    position: window.testMap.focus.at(-1),
    bounds: window.testMap.fit.at(-1).length,
  }))
  assert.deepEqual(check.colors, ['#1465d8', '#dc2774'])
  assert.deepEqual(check.position, { lat: rows[1].location.latitude, lng: 106.68 })
  assert.equal(check.bounds, 5)
  await click('Điểm hẹn')
  await click('Toàn tuyến')
  await snap('places-routes')
  await page.setViewportSize({ width: 360, height: 810 })
  await snap('places-phone')
  await page.locator('.places-list').scrollIntoViewIfNeeded()
  await snap('places-list-phone')
  failB = true
  await page.getByLabel('Phương tiện của người ấy').selectOption('WALK')
  await page.getByText('Lỗi tuyến B').waitFor()
  assert.deepEqual(
    requests.at(-1).origins.map((p) => p.id),
    ['b']
  )
  await page.waitForFunction(() => window.testMap.lines.filter((l) => l.map).length === 2)
  failB = false
  await click('Thử lại tuyến bị lỗi')
  await page.getByText('6,8 km · 23 phút').waitFor()
  await b.fill('')
  await page.waitForFunction(() => window.testMap.lines.filter((l) => l.map).length === 2)
  assert.equal(await page.locator('.trip-stat').count(), 1)
  await page.evaluate(() =>
    window.testMap.markers
      .find((m) => m.map && m.title.includes('Nắng Chiều'))
      .dispatchEvent(new Event('gmp-click'))
  )
  await page.waitForFunction(
    () =>
      document.querySelector('.details h2').textContent.includes('Nắng Chiều') &&
      document.querySelector('.trip-stat').textContent.includes('4,2 km')
  )
  assert.equal(requests.at(-1).destinationId, 'p3')
  assert.equal(await page.evaluate(() => window.testMap.count), 1)
  await click('Đóng chi tiết')
  await page.waitForFunction(() => !window.testMap.lines.some((l) => l.map))
  assert.equal(await cards.count(), 2)
  await page.getByLabel('Lọc theo số sao').selectOption('0')
  await page.getByLabel('Sắp xếp địa điểm').selectOption('relevance')
  assert.ok((await cards.first().textContent()).includes('Cà phê Hoa'))
  assert.ok((await cards.last().textContent()).includes('Chưa có đánh giá'))
  // Rapidly switch venues while the first route is in flight. Its response must never overwrite the next.
  let release
  const waiting = new Promise((resolve) => (release = resolve))
  const busy = page.waitForRequest(
    (r) => r.url().endsWith('/api/routes') && r.postDataJSON().destinationId === 'p1'
  )
  await page.route('**/api/routes', async (route) => {
    const body = route.request().postDataJSON()
    const stale = body.destinationId === 'p1'
    if (stale) await waiting
    await route
      .fulfill({
        json: [
          { id: 'a', distanceMeters: stale ? 700 : 800, durationSeconds: 120, encodedPolyline: 'blue' },
        ],
      })
      .catch(() => {})
  })
  await cards.first().click()
  await busy
  await cards.nth(1).click()
  await page.getByText('800 m · 2 phút').waitFor()
  release()
  await page.waitForTimeout(150)
  assert.equal(await page.getByText('700 m · 2 phút').count(), 0)
  await page.route('**/api/places?*', (route) => route.fulfill({ json: [] }))
  await click('Công viên')
  await page.getByText('Chưa có kết quả. Thử tên đường hoặc khu vực khác.').waitFor()
  assert.equal(await cards.count(), 0)
  assert.equal(await page.locator('.details').count(), 0)
}
