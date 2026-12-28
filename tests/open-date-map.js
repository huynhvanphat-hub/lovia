import assert from 'node:assert/strict'

export async function checkOpenDateMap(browser, url) {
  const page = await browser.newPage({
    viewport: { width: 390, height: 820 },
    isMobile: true,
    hasTouch: true,
  })
  page.setDefaultTimeout(6500)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const taps = []
  const area = {
    text: 'Thủ Dầu Một',
    id: 'box:106.62,10.94,106.70,11',
    location: { latitude: 10.97, longitude: 106.66 },
  }
  const cafe = {
    id: 'geo_1',
    name: 'Góc nhỏ',
    source: 'geoapify',
    location: area.location,
    address: area.text,
  }
  let offline = true
  const tile = (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"/>',
    })
  await page.route('https://tile.openstreetmap.org/**', (route) => route.abort())
  await page.route('**/api/map-tiles/**', (route) => (offline ? route.abort() : tile(route)))
  await page.route('**/api/me', async (route) => {
    const response = await route.fetch()
    await route.fulfill({
      json: {
        ...(await response.json()),
        mapProvider: 'geoapify',
        placesEnabled: true,
        routesEnabled: true,
      },
    })
  })
  await page.route('**/api/places**', async (route) => {
    const u = new URL(route.request().url())
    if (u.pathname.endsWith('/resolve-link'))
      return route.fulfill({
        json: { name: 'Xưởng Lá', address: '12 Nguyễn Huệ', location: area.location },
      })
    if (u.pathname.endsWith('/save'))
      return route.fulfill({
        json: { ...route.request().postDataJSON(), id: 'geo_saved_1', source: 'lovia' },
      })
    if (u.pathname.endsWith('/suggest')) return route.fulfill({ json: [area] })
    if (u.pathname.endsWith('/nearby')) {
      const location = route.request().postDataJSON()
      taps.push(location)
      return route.fulfill({
        json: { ...cafe, id: 'geo_pin_2', name: 'Vị trí đã ghim', pin: true, location },
      })
    }
    if (u.pathname.endsWith('/places')) {
      const empty = u.searchParams.get('area') === 'Đà Lạt'
      return route.fulfill({
        json: empty
          ? { places: [], bounds: [108.39, 11.91, 108.49, 11.97] }
          : {
              places: [cafe, { ...cafe, id: 'geo_3', name: 'Cà phê cùng tòa nhà' }],
              bounds: [106.62, 10.94, 106.7, 11],
            },
      })
    }
    return route.fulfill({
      json: {
        reviews: [
          {
            author: 'Bạn',
            rating: 5,
            updated: 1,
            text: 'https://www.tiktok.com/@food/video/7716456584515161377?share=1',
          },
        ],
      },
    })
  })
  await page.goto(url + '/#places')
  const map = page.locator('.leaflet-date')
  await page.route('**/api/routes', (route) =>
    route.fulfill({
      json: [
        {
          id: 'b',
          originLocation: { latitude: 10.98, longitude: 106.65 },
          areaOrigin: true,
          traffic: 'approximated',
          distanceMeters: 31519,
          durationSeconds: 5250,
          path: [
            [10.98, 106.65],
            [10.97, 106.66],
          ],
        },
      ],
    })
  )
  const region = page.getByLabel('Khu vực muốn đến', { exact: true })
  const search = page.getByRole('button', { name: 'Tìm kiếm', exact: true })
  await map.waitFor()
  await page.locator('.map-retry').waitFor()
  offline = false
  await page.locator('.map-retry').tap()
  await map.locator('.leaflet-tile-loaded[src*="/api/map-tiles/"]').first().waitFor()
  assert.equal((await map.boundingBox()).height, 300)
  assert.ok(await map.evaluate((el) => getComputedStyle(el).touchAction.includes('pan-y')))
  assert.ok(
    await page
      .locator('.places input, .places select')
      .evaluateAll((fields) => fields.every((el) => parseFloat(getComputedStyle(el).fontSize) >= 16))
  )
  for (const item of [search, page.locator('.map-out')]) {
    const bounds = await item.boundingBox()
    assert.ok(bounds.width >= 44 && bounds.height >= 44)
  }
  await page.setViewportSize({ width: 820, height: 390 })
  await page.waitForFunction(() => document.querySelector('.leaflet-date').clientWidth > 650)
  await page.waitForTimeout(350)
  await page.setViewportSize({ width: 390, height: 820 })
  await page.waitForTimeout(350)
  await region.fill('thu dau mot')
  await page.getByRole('option', { name: area.text }).tap()
  const tapCenter = async () => {
    const { width, height } = await map.boundingBox()
    await map.tap({ position: { x: width / 2, y: height / 2 } })
    await page.locator('.map-preview strong').getByText('Vị trí đã ghim').waitFor()
  }
  await tapCenter()
  assert.equal(await page.locator('.map-preview .review-search').count(), 0)
  assert.ok(Math.abs(taps[0].latitude - 10.97) < 0.002)
  assert.match(
    await page.locator('.details .primary').getAttribute('href'),
    /destination=10\.97|destination=10\.96/
  )
  await page.getByLabel('Tìm địa điểm').fill('quán cafe đẹp')
  const request = page.waitForRequest((r) => r.url().includes('/api/places?'))
  await search.tap()
  const params = new URL((await request).url()).searchParams
  assert.equal(params.get('areaId'), area.id)
  assert.equal(params.get('view'), 'map')
  const pins = page.locator('.lovia-pin')
  await pins.nth(1).waitFor()
  const [p1, p2] = await pins.evaluateAll((nodes) => nodes.map((n) => n.getBoundingClientRect()))
  assert.ok(Math.hypot(p1.x - p2.x, p1.y - p2.y) >= 32)
  const review = page.locator('.place-actions .review-search').first()
  const target = new URL(await review.getAttribute('href'))
  assert.equal(target.hostname, 'www.tiktok.com')
  assert.equal(target.searchParams.get('q'), 'review Góc nhỏ Thủ Dầu Một')
  await pins.first().tap()
  await page.locator('.preview-info').getByText(cafe.name).waitFor()
  assert.equal(await page.locator('.map-preview .review-search').getAttribute('href'), target.href)
  await page.locator('.preview-info').tap()
  await page.waitForFunction(() => document.querySelector('.details').getBoundingClientRect().top < 180)
  assert.equal(await page.locator('.details h2').innerText(), cafe.name)
  assert.equal(await page.locator('.place-videos .review-search').getAttribute('href'), target.href)
  assert.equal(
    await page.locator('.review-video a').getAttribute('href'),
    'https://www.tiktok.com/@food/video/7716456584515161377'
  )
  await page.route('https://www.tiktok.com/player/**', (route) => route.fulfill({ body: '<html></html>' }))
  await page.getByRole('button', { name: 'Xem trước', exact: true }).tap()
  assert.match(
    await page.locator('.place-videos iframe').getAttribute('src'),
    /player\/v1\/7716456584515161377\?/
  )
  await page.getByRole('button', { name: 'Đóng video', exact: true }).tap()
  assert.equal(await page.locator('.place-videos iframe').count(), 0)
  await page.getByLabel('Đóng chi tiết').tap()
  await page.locator('.place').first().tap()
  await page.locator('.preview-info').waitFor()
  await page.getByLabel('Địa chỉ người ấy', { exact: true }).fill('Thủ Dầu Một')
  await page.locator('.trip-stat').getByText('31,5 km · khoảng 1 giờ 28 phút').waitFor()
  await page.getByText(/điểm đại diện/).waitFor()
  const directions = new URL(await page.locator('.trip-stat a').getAttribute('href'))
  assert.equal(directions.searchParams.get('origin'), area.text)
  assert.equal(directions.searchParams.get('destination'), 'Góc nhỏ, Thủ Dầu Một')
  assert.ok(!directions.searchParams.has('destination_place_id'))
  assert.equal(
    new URL(await page.locator('.map-out').getAttribute('href')).searchParams.get('query'),
    'Góc nhỏ, Thủ Dầu Một'
  )
  assert.equal(directions.searchParams.get('travelmode'), 'two-wheeler')
  await page.getByLabel('Địa chỉ người ấy', { exact: true }).fill('')
  assert.equal(taps.length, 1)
  await page.getByLabel('Lọc theo số sao').selectOption('4')
  await page.locator('.no-match').waitFor()
  await search.tap()
  await pins.first().waitFor()
  assert.equal(await page.getByLabel('Lọc theo số sao').inputValue(), '0')
  await region.fill('Đà Lạt')
  await search.tap()
  await page.getByText(/Chưa có kết quả/).waitFor()
  assert.equal(await page.locator('.lovia-pin').count(), 0)
  await tapCenter()
  assert.ok(Math.abs(taps[1].longitude - 108.44) < 0.002)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true)
  await page.getByRole('button', { name: 'Không tìm thấy? Dán link Google Maps tại đây' }).tap()
  await page.getByLabel('Liên kết Google Maps').fill('https://maps.app.goo.gl/abc')
  await page.getByRole('button', { name: 'Đọc liên kết' }).tap()
  await page.getByRole('button', { name: 'Lưu và chọn địa điểm' }).tap()
  await page.locator('.details h2').getByText('Xưởng Lá').waitFor()
  assert.equal(await page.locator('.place-grid .place').count(), 1)
  const saved = new URL(await page.locator('.details > a.textbtn').getAttribute('href'))
  assert.equal(saved.searchParams.get('query'), 'Xưởng Lá, 12 Nguyễn Huệ')
  assert.equal(
    new URL(await page.locator('.details .review-search').getAttribute('href')).searchParams.get('q'),
    'review Xưởng Lá 12 Nguyễn Huệ'
  )
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  assert.deepEqual(errors, [])
  await page.close()
}
