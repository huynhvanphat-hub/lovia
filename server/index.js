import { startupError } from './mysql/startup-error.js'
import express from 'express'
import { createApp } from './app.js'
import path from 'node:path'
import { importInbox } from './import-inbox.js'

const apiOnly = process.env.API_ONLY === 'true'
const host = process.env.HOST || (apiOnly ? '0.0.0.0' : '127.0.0.1')
const port = Number(process.env.PORT || 3000)
async function start() {
  let server
  try {
    server = createApp()
  } catch (error) {
    if (error.code !== 'LOVIA_ALREADY_RUNNING') throw error
    const url = 'http://' + host + ':' + port
    const status = await fetch(url + '/api/me', { signal: AbortSignal.timeout(10000), redirect: 'error' })
      .then((response) => response.ok && response.json())
      .catch(() => null)
    if (typeof status?.accountsEnabled !== 'boolean') {
      console.error('Lovia đang dùng thư mục dữ liệu này. Hãy kiểm tra terminal đã chạy Lovia trước đó.')
      process.exitCode = 1
      return
    }
    console.log('Lovia đang chạy. Mở ' + url + ' trên Chrome. Bạn có thể đóng terminal này.')
    return
  }
  const { app, ready } = server
  try {
    await ready
  } catch (e) {
    console.error('Không khởi động được kho MySQL Lovia.', startupError(e))
    process.exit(1)
  }
  if (!apiOnly && process.argv.includes('--dev')) {
    const { createServer } = await import('vite')
    const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' })
    app.use(vite.middlewares)
  } else if (!apiOnly) {
    app.use(express.static(path.resolve('dist')))
    app.get('/{*page}', (req, res) => res.sendFile(path.resolve('dist/index.html')))
  }
  app.listen(port, host, () => {
    console.log('Lovia • http://' + host + ':' + port)
    if (!apiOnly) void importInbox(process.env.MUSIC_INBOX)
  })
}

await start()
