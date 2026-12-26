import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import express from 'express'
import { chromium } from 'playwright-core'
import { createApp } from '../server/app.js'

assert.match(process.env.MYSQL_DATABASE || '', /^lovia_qa(_[a-z0-9]+)?$/)
const suffix = randomBytes(8).toString('hex')
const env = { ...process.env, GOOGLE_CLIENT_ID: '' }
const { app, ready, close } = createApp({
  env,
  root: mkdtempSync(join(tmpdir(), 'lovia-google-ui-')),
  verifyGoogle: async (nonce, aud) => ({
    iss: 'https://accounts.google.com',
    aud,
    nonce,
    exp: Date.now() / 1000 + 120,
    sub: suffix,
    email: 'ui' + suffix + '@gmail.com',
    email_verified: true,
    name: 'Lovia QA',
  }),
})
await ready
app.use(express.static('dist'))
const server = app.listen(0, '127.0.0.1')
await once(server, 'listening')
const base = 'http://127.0.0.1:' + server.address().port
const browser = await chromium.launch({ channel: 'chrome', headless: true })
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } })
  page.setDefaultTimeout(10000)
  const click = (name) => page.getByRole('button', { name, exact: true }).last().click()
  let loads = 0
  await page.route('**/*', (route) => {
    if (route.request().url().startsWith(base)) return route.continue()
    if (route.request().url().startsWith('https://accounts.google.com/gsi/client?')) {
      loads++
      return route.fulfill({
        contentType: 'application/javascript',
        body: `
        let config
        window.google={accounts:{id:{
          initialize(c){if(config)throw Error('Duplicate initialization');config=c},
          renderButton(el,opts){
            if(opts.text!=='continue_with'||opts.locale!=='vi')throw Error('Unexpected button')
            const button=document.createElement('button')
            button.textContent='Google QA'
            button.onclick=()=>config.callback({credential:config.nonce})
            el.append(button)
          }
        }}}
      `,
      })
    }
    return route.abort()
  })
  await page.goto(base)
  await click('Đăng nhập')
  await page.locator('dialog .google-setup').waitFor()
  assert.equal(loads, 0)
  await click('Đóng')
  env.GOOGLE_CLIENT_ID = '123456-test.apps.googleusercontent.com'
  await click('Đăng nhập')
  await page.getByText('Google QA').waitFor()
  await click('Chưa có tài khoản? Đăng ký')
  await page.getByText('Google QA').waitFor()
  await click('Đóng')
  await click('Đăng nhập')
  await click('Google QA')
  assert.equal(loads, 1)
  await click('Tài khoản của bạn')
  await page.getByText('Đã liên kết với Google').waitFor()
  assert.equal(await page.getByText('Đổi mật khẩu', { exact: true }).count(), 0)
  await click('Đăng xuất')
  await click('Đăng nhập')
  await click('Google QA')
  await click('Tài khoản của bạn')
  await page.getByText('Đã liên kết với Google').waitFor()
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  console.log('Chrome: unconfigured, Google button mock, registration, logout, repeat login OK')
} finally {
  await browser.close()
  server.close()
  await close()
}
