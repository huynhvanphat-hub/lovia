import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { readdir, readFile } from 'node:fs/promises'
import path from 'node:path'
import ffmpeg from 'ffmpeg-static'
import { songs, highlight, maxMusicSeconds } from '../shared/music.js'
import { HttpError } from './places.js'

const run = promisify(execFile)
export function musicLibrary(dir = path.resolve('music')) {
  let active = 0
  async function available() {
    const files = await readdir(dir, { withFileTypes: true }).catch(() => [])
    const map = new Map(
      files
        .filter((f) => f.isFile() && /^(0[1-9]|1[0-9]|2[0-8])\.(mp3|wav)$/i.test(f.name))
        .map((f) => [f.name.slice(0, 2), { name: f.name }])
    )
    const folder = path.join(dir, 'highlights')
    const index = await readFile(path.join(folder, 'index.json'), 'utf8')
      .then(JSON.parse)
      .catch(() => ({}))
    for (const file of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
      const id = file.name.slice(0, 2)
      if (
        file.isFile() &&
        /^\d\d\.mp3$/.test(file.name) &&
        index[id]?.verified &&
        (!index[id].title || index[id].title === songs.find((s) => s.id === id)?.title) &&
        index[id].length > 0 &&
        index[id].length <= maxMusicSeconds
      ) {
        map.set(id, {
          name: path.join('highlights', file.name),
          seconds: index[id].length,
          start: index[id].start,
        })
      }
    }
    return map
  }
  return {
    async list() {
      const files = await available()
      return songs.map((s) => ({
        ...s,
        ready: files.has(s.id),
        seconds: files.get(s.id)?.seconds,
        start: files.get(s.id)?.start,
      }))
    },
    // Only pre-cut highlights can be streamed directly. Never serve a source recording.
    async highlightPath(id) {
      const entry = (await available()).get(id)
      return entry?.seconds ? path.resolve(dir, entry.name) : null
    },
    async clip(id) {
      const entry = (await available()).get(id)
      if (!entry) throw new HttpError(404, 'Chưa có bản thu cho bài này.')
      const file = entry.name
      if (entry.seconds) return readFile(path.join(dir, file))
      if (active >= 2) throw new HttpError(429, 'Đang phân tích nhạc. Vui lòng thử lại sau ít giây.')
      active++
      try {
        const args = [
          '-nostdin',
          '-v',
          'error',
          '-protocol_whitelist',
          'file',
          '-f',
          file.slice(-3).toLowerCase(),
          '-i',
          path.resolve(dir, file),
          '-vn',
        ]
        const decode = async (options) =>
          (
            await run(process.env.FFMPEG_PATH || ffmpeg, [...args, ...options, 'pipe:1'], {
              encoding: 'buffer',
              windowsHide: true,
              maxBuffer: 32 * 1024 * 1024,
              timeout: 30000,
            })
          ).stdout
        const pcm = await decode(['-ac', '1', '-ar', '4000', '-t', '1800', '-f', 'f32le'])
        const start = highlight(
          new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + pcm.byteLength)),
          4000,
          maxMusicSeconds
        )
        return await decode([
          '-ss',
          String(start),
          '-t',
          String(maxMusicSeconds),
          '-map_metadata',
          '-1',
          '-b:a',
          '192k',
          '-f',
          'mp3',
        ])
      } catch {
        throw new HttpError(422, 'Không đọc được bản thu. Hãy kiểm tra tệp nhạc.')
      } finally {
        active--
      }
    },
  }
}
