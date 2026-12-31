import { checkOpenDateMap } from './open-date-map.js'
import { checkDateMap } from './date-map.js'
import ffmpeg from 'ffmpeg-static'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright-core'
import assert from 'node:assert/strict'
import { once } from 'node:events'
import { edition } from '../server/capcut.js'
import { mkdtempSync, mkdirSync, copyFileSync, writeFileSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import express from 'express'
import { createApp } from '../server/app.js'

const root = mkdtempSync(join(tmpdir(), 'lovia-browser-'))
execFileSync(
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
    join(root, 'Mau 3.mp4'),
  ],
  { windowsHide: true }
)
const soundDir = join(root, 'empty', 'capcut')
mkdirSync(soundDir, { recursive: true })
copyFileSync(join(root, 'Mau 3.mp4'), join(soundDir, edition().items[0].id.slice(3) + '-01.mp4'))
const highlights = join(root, 'empty', 'highlights')
mkdirSync(highlights)
const testTracks = {}
for (const id of ['01', '02']) {
  copyFileSync('public/piano.mp3', join(highlights, id + '.mp3'))
  testTracks[id] = { verified: true, length: 30 }
}
writeFileSync(join(highlights, 'index.json'), JSON.stringify(testTracks))

async function checkMusic(page, touch = false) {
  const press = (el) => (touch ? el.tap() : el.click())
  await press(page.locator('.cc-music'))
  const dialog = page.getByRole('dialog')
  const first = dialog.locator('.song-row').first()
  const player = await dialog.locator('audio').elementHandle()
  const waitPlaying = (id) =>
    page.waitForFunction((id) => {
      const a = document.querySelector('dialog audio')
      return !a.paused && a.currentTime > 0 && a.src.endsWith('/music/' + id)
    }, id)
  await press(first.getByLabel('Phát Thành Đô'))
  await waitPlaying('01')
  await press(first.getByLabel('Tạm dừng Thành Đô'))
  assert.ok(await player.evaluate((a) => a.paused))
  await press(first.getByLabel('Phát Thành Đô'))
  await waitPlaying('01')
  await press(dialog.locator('.song-row').nth(1).locator('.audition-btn'))
  await waitPlaying('02')
  assert.equal(await dialog.locator('.song-row.playing').count(), 1)
  assert.equal(await dialog.locator('.song-row').nth(2).locator('.song-actions :disabled').count(), 2)
  const pending = page.waitForEvent('download')
  await press(first.getByLabel('Tải về Thành Đô'))
  const download = await pending
  assert.equal(download.suggestedFilename(), '01 - Thành Đô.mp3')
  assert.deepEqual(readFileSync(await download.path()), readFileSync('public/piano.mp3'))
  if (touch) await page.screenshot({ path: '.tmp/song-mobile.jpg' })
  await press(dialog.getByLabel('Đóng'))
  await dialog.waitFor({ state: 'detached' })
  assert.ok(await player.evaluate((a) => a.paused && !a.hasAttribute('src')))
}

const { app, close } = createApp({ root, env: { MUSIC_DIR: join(root, 'empty'), CAPCUT_DIR: root } })
app.use(express.static('dist'))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const url = 'http://127.0.0.1:' + server.address().port
const errors = []
let browser
try {
  mkdirSync('.tmp', { recursive: true })
  browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1440, height: 960 } })
  page.setDefaultTimeout(7500)
  page.on('pageerror', (e) => {
    console.log(e.message)
    errors.push(e.message)
  })
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  // Avoid sending a real search during repeatable UI tests.
  await page.route('https://www.google.com/maps**', (route) =>
    route.fulfill({ body: 'Map', contentType: 'text/html' })
  )
  await page.route('https://www.tiktok.com/**', (route) =>
    route.fulfill({ body: '<body>Video</body>', contentType: 'text/html' })
  )
  await page.goto(url)
  const click = (name) => page.getByRole('button', { name, exact: true }).first().click()
  const snap = async (name) => {
    await page.evaluate(() => document.fonts.ready)
    await page.waitForTimeout(300)
    await page.screenshot({ path: '.tmp/' + name + '.jpg', quality: 90 })
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow: ' + name
    )
  }
  await page.locator('.cc-grid').waitFor()
  const count = await page.locator('.cc-open[href*="capcut.com"]').count()
  assert.equal(count, edition().items.length)
  const christmas = edition().items.filter((t) => t.topics.includes('christmas'))
  if (christmas.length) {
    await click('Giáng sinh')
    assert.equal(await page.locator('.cc-grid .cc-noel').count(), christmas.length)
    assert.equal(await page.locator('.cc-open').count(), christmas.length)
    await click('Xu hướng')
  }
  await checkMusic(page)
  const first = page.locator('.cc-grid article').first()
  const title = await first.locator('h3').innerText()
  const song = await first.locator('.cc-song').innerText()
  const href = await first.locator('.cc-open').getAttribute('href')
  assert.equal(await first.locator('h3 a').getAttribute('href'), href)
  assert.equal(await first.locator('.cc-preview a').count(), 0)
  assert.match(href, /^https:\/\/www\.capcut\.com\/(vi-vn\/)?template-detail\/[^/]+\/\d+$/)
  await page.locator('.catalog').evaluate((el) => el.scrollIntoView())
  await page.waitForFunction(() => {
    const v = document.querySelector('.cc-preview video')
    return (
      v &&
      v.videoWidth === 360 &&
      v.videoHeight === 640 &&
      v.loop &&
      v.muted &&
      !v.paused &&
      v.currentTime > 0.25
    )
  })
  await snap('weekly')
  await first.locator('.cc-expand').click()
  await page.waitForFunction(() => {
    const v = document.querySelector('.cc-full video')
    return v && v.currentTime > 0 && !v.paused && v.muted && v.controls && !v.loop
  })
  assert.equal(await page.locator('.cc-preview video').count(), 0)
  assert.equal(await page.locator('.cc-now strong').textContent(), title)
  assert.match(await page.locator('.cc-now small').textContent(), /chưa có âm thanh gốc/)
  await page.locator('.cc-full video').evaluate((v) => (v.currentTime = 5))
  await page.keyboard.press('Escape')
  await first.locator('.cc-expand').click()
  await page.waitForFunction(() => {
    const v = document.querySelector('.cc-full video')
    return v && v.currentTime > 0 && v.currentTime < 2 && v.muted && !v.paused
  })
  await click('Đóng')
  await page.locator('.cc-preview video').first().waitFor()
  const phone = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    userAgent: 'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/125 Mobile Safari/537.36',
    reducedMotion: 'reduce',
  })
  await phone.route('https://www.capcut.com/**', (route) =>
    route.fulfill({ body: 'CapCut fallback', contentType: 'text/html' })
  )
  // Test with a generated fixture even on a checkout with no private MP4s.
  await phone.route('**/api/tiktok*', async (route) => {
    const response = await route.fetch()
    const data = await response.json()
    const clip = data.clips[0]
    if (clip) clip.preview_url = '/previews/tt_' + clip.id + '-0123456789abcdef.mp4'
    await route.fulfill({ response, json: data })
  })
  await phone.route('**/previews/tt_*-0123456789abcdef.mp4', (route) =>
    route.fulfill({ path: join(root, 'Mau 3.mp4'), contentType: 'video/mp4' })
  )
  await phone.goto(url)
  await checkMusic(phone, true)
  await phone.locator('.cc-grid article').first().scrollIntoViewIfNeeded()
  await phone.locator('.cc-preview video').first().waitFor()
  assert.ok(
    await phone
      .locator('.cc-preview video')
      .first()
      .evaluate((v) => v.paused)
  )
  const phoneCard = phone.locator('.cc-grid article').first()
  const before = phone.url()
  await phoneCard.locator('.cc-sound span').tap()
  await phoneCard.getByRole('status').waitFor()
  assert.match(await phoneCard.getByRole('status').innerText(), /chưa có âm thanh gốc/)
  assert.ok(await phoneCard.locator('video').evaluate((v) => v.muted))
  assert.equal(await phone.locator('dialog').count(), 0)
  await phoneCard.locator('.heart').tap()
  await phoneCard.locator('.heart.liked').waitFor()
  const tikPhone = phone.locator('.tik-card').first()
  await tikPhone.scrollIntoViewIfNeeded()
  await tikPhone.locator('.cc-sound').tap()
  await phone.waitForFunction(() => {
    const v = document.querySelector('.tik-card video')
    return v && !v.muted && !v.paused && v.currentTime > 0 && v.src.includes('/previews/tt_')
  })
  assert.equal(await phone.locator('video').evaluateAll((vs) => vs.filter((v) => !v.muted).length), 1)
  await tikPhone.locator('.cc-sound').tap()
  await phoneCard.scrollIntoViewIfNeeded()
  const silentCard = phone.locator('.cc-grid article').nth(1)
  assert.equal(await silentCard.locator('a').count(), 2)
  await silentCard.locator('button.cc-sound span').tap()
  await silentCard.getByRole('status').waitFor()
  assert.equal(await silentCard.locator('button.cc-sound').getAttribute('aria-pressed'), 'false')
  assert.equal(phone.url(), before)
  const cardLink = phone.locator('.cc-open').first()
  assert.ok((await cardLink.boundingBox()).height >= 44)
  assert.equal(await cardLink.getAttribute('target'), '_self')
  assert.equal(await cardLink.getAttribute('href'), href)
  await cardLink.tap()
  await phone.waitForURL((target) => decodeURI(target.href) === decodeURI(href), { timeout: 6500 })
  await phone.close()
  await click('Tạm dừng ' + title)
  await click('Phát thử ' + title)
  await click('Lưu ' + title)
  await page.getByLabel('Bỏ lưu ' + title, { exact: true }).waitFor()
  await page.getByText('Thư viện', { exact: true }).first().click()
  await page.reload()
  await page.locator('.cc-open').waitFor()
  assert.equal(await page.locator('.cc-open').getAttribute('href'), href)
  await page.locator('.cc-expand').click()
  await page.locator('.cc-full video').waitFor()
  await click('Đóng')
  await click('Bỏ lưu ' + title)
  await page.locator('.cc-open').waitFor({ state: 'hidden' })
  await page.getByText('Mẫu video', { exact: true }).first().click()
  await page.locator('.searchbox input').fill(song)
  await page.getByText(title, { exact: true }).first().waitFor()
  await page.locator('.searchbox input').clear()
  await page.locator('.cc-grid .tik-card').first().waitFor()
  assert.equal(await page.locator('.catalog .cc-grid').count(), 1)
  assert.equal(await page.getByText('Sửa trong Lovia').count(), 0)
  assert.equal(await page.getByText('Tải & chỉnh sửa').count(), 0)
  assert.equal(await page.locator('.cc-grid .cc-open').first().innerText(), 'Dùng mẫu trên CapCut')
  await snap('desktop')
  const lookups = []
  page.on('request', (req) => {
    if (req.url().includes('/api/tiktok?') || req.url().includes('/api/capcut-search?'))
      lookups.push(req.url())
  })
  const search = page.locator('.searchbox input')
  await search.fill('Nhịp cười Đà Lạt & 2027')
  await page.locator('.search-away').waitFor()
  const links = await page.locator('.away-buttons a').evaluateAll((tags) => tags.map((a) => a.href))
  assert.equal(links.length, 2)
  assert.equal(new URL(links[0]).searchParams.get('q'), 'Nhịp cười Đà Lạt & 2027')
  assert.equal(new URL(links[1]).hostname, 'www.tiktok.com')
  assert.equal(new URL(links[1]).searchParams.get('q'), 'Nhịp cười Đà Lạt & 2027 template CapCut')
  await page.locator('.catalog').evaluate((el) => el.scrollIntoView())
  await snap('external-search')
  await click('Đã tìm thấy mẫu? Dán link để lưu')
  await page
    .locator('.share-template input[name=url]')
    .fill('https://vt.tiktok.com/ZSwTest123/?utm_source=test')
  await click('Lưu vào Góc đóng góp')
  await page.locator('.shared-tiles a').waitFor()
  const other = await browser.newPage({ viewport: { width: 375, height: 812 } })
  other.setDefaultTimeout(6000)
  await other.goto(url)
  await other.locator('.template-tools a[href="#community"]').click()
  assert.equal(await other.locator('header a[href="#community"]').count(), 0)
  await other.getByRole('heading', { name: 'Góc đóng góp' }).waitFor()
  await other.getByText(/Mẫu được Admin duyệt/).waitFor()
  const savedLink = other.locator('.community-links a[href="https://vt.tiktok.com/ZSwTest123/"]')
  await savedLink.waitFor()
  await other.reload()
  await savedLink.waitFor()
  await other.locator('nav a[href="#home"]').click()
  await other.locator('.searchbox input').fill('nhip cuoi da lat')
  await other.locator('.shared-tiles a').waitFor()
  assert.equal(
    await other.locator('.shared-tiles a').getAttribute('href'),
    'https://vt.tiktok.com/ZSwTest123/'
  )
  await other.locator('.searchbox input').fill('mau xa la 2027')
  await other.locator('.search-away').waitFor()
  await other.locator('.catalog').evaluate((el) => el.scrollIntoView())
  await other.screenshot({ path: '.tmp/phone-away.jpg' })
  assert.ok(await other.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await other.close()
  await page.locator('.searchbox input').fill('giut giut')
  const tik = page.locator('.cc-grid .tik-card').first()
  await tik.scrollIntoViewIfNeeded()
  await tik.locator('video, .tik-unavailable').waitFor()
  assert.equal(await page.locator('.search-away').count(), 0)
  assert.deepEqual(lookups, [])
  const link = tik.getByRole('link', { name: 'Xem trên TikTok' })
  const target = await link.getAttribute('href')
  assert.match(target, /^https:\/\/www\.tiktok\.com\/@[\w.]+\/video\/\d+$/)
  if (await tik.locator('video').count())
    assert.ok((await tik.locator('video').getAttribute('src')).includes(target.split('/').at(-1)))
  else assert.match(await tik.innerText(), /chưa có âm thanh gốc/)
  await page
    .context()
    .route('https://www.tiktok.com/@*/video/*', (route) => route.fulfill({ body: 'TikTok' }))
  const opened = page.waitForEvent('popup')
  await link.click()
  const original = await opened
  await original.waitForURL(target)
  await original.close()
  assert.equal(await page.locator('dialog').count(), 0)
  await page.getByText('Thư viện', { exact: true }).first().click()
  await page.locator('.library-top').waitFor()
  assert.equal(await page.locator('input[accept=".lovia"]').count(), 0)
  await page.getByText('Mẫu video', { exact: true }).first().click()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.locator('.catalog').evaluate((el) => el.scrollIntoView())
  await snap('weekly-phone')
  await click('Tạo video')
  await snap('mobile-editor')
  await page.setViewportSize({ width: 1366, height: 900 })
  await page
    .locator('input[multiple]')
    .setInputFiles(['public/covers/sunset.webp', 'public/covers/escape.webp', 'public/covers/always.webp'])
  await page.getByLabel('Chữ trên video').fill('Ngày mình gặp nhau')
  await page.getByLabel('Thời gian mỗi ảnh').selectOption('1')
  await page.getByLabel('Tỉ lệ').selectOption('16:9')
  await page.getByLabel('Cách hiển thị ảnh').selectOption('fit')
  await snap('landscape')
  await page.getByLabel('Cách hiển thị ảnh').selectOption('in')
  await page.getByLabel('Tỉ lệ').selectOption('9:16')
  await page.locator('.music-choice').click()
  await page.getByLabel('Tìm bài hát').fill('thanh do')
  assert.equal(await page.locator('.song-row').count(), 1)
  await snap('songs')
  await page.getByRole('button', { name: 'Dùng bài Thành Đô', exact: true }).click()
  await page.getByText('Đoạn gợi ý', { exact: false }).waitFor()
  await page.getByLabel('Điểm bắt đầu nhạc').press('Home')
  await click('Phát thử')
  await page.waitForTimeout(900)
  await click('Tạm dừng')
  await snap('editor')
  await page.locator('.submit').click()
  await page.getByText('Tải MP4').waitFor({ timeout: 35000 })
  await page.waitForFunction(() => document.querySelector('video')?.videoWidth === 720)
  await snap('library')
  const download = page.waitForEvent('download')
  await page.getByText('Tải MP4').click()
  await (await download).saveAs('.tmp/export.mp4')
  await click('Xóa video')
  await page.locator('dialog .primary').click()
  await page.getByText('Bạn chưa xuất video nào.').waitFor()
  await checkDateMap(page, click, snap)
  await checkOpenDateMap(browser, url)
  assert.deepEqual(errors, [])
  console.log('Lovia UI OK')
} finally {
  await browser?.close()
  server.close()
  close()
}
