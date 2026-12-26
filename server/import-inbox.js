import { execFile } from 'node:child_process'
import { watch } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { songs } from '../shared/music.js'

// Only enabled on the local machine that declared the inbox. Never accept a directory from HTTP.
// The one-time import stops watching once all the numbered songs have validated excerpts.
export async function importInbox(dir) {
  if (!dir) return
  let running = false
  let timer
  let watcher
  async function complete() {
    const index = await readFile('music/highlights/index.json', 'utf8')
      .then(JSON.parse)
      .catch(() => ({}))
    return songs.every((s) => index[s.id]?.verified)
  }
  if (await complete()) return
  function schedule() {
    clearTimeout(timer)
    timer = setTimeout(check, 15000)
    timer.unref()
  }
  function check() {
    if (running) {
      schedule()
      return
    }
    running = true
    execFile(
      process.execPath,
      ['scripts/import-music.js', dir],
      { windowsHide: true, timeout: 900000 },
      async (error, out) => {
        running = false
        if (error) console.warn('Chưa thể nhập hết nhạc. Hãy kiểm tra thư mục nguồn.')
        if (await complete()) {
          watcher?.close()
          clearTimeout(timer)
          console.log('Đã nhận đủ bản thu. Dừng theo dõi thư mục.')
        } else if (out?.includes('Đang tải')) schedule()
      }
    )
  }
  try {
    watcher = watch(dir, { persistent: false }, (event, file) => {
      if (!file || /\.(wav|mp3)$/i.test(file)) schedule()
    })
    watcher.on('error', () => console.warn('Không theo dõi được thư mục nhạc.'))
    check()
  } catch {
    console.warn('Không tìm thấy MUSIC_INBOX.')
  }
}
