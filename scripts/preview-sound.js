// Mix user-supplied highlights with full, silent video tracks offline.
import { mkdirSync, existsSync, renameSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
import { edition } from '../server/capcut.js'
import { musicLibrary } from '../server/songs.js'

const music = path.resolve(process.env.MUSIC_DIR || 'music')
const library = musicLibrary(music)
const folder = path.join(music, 'capcut')
const input = path.resolve(process.argv[2] || 'music/capcut-silent')
const bin = process.env.FFMPEG_PATH || ffmpeg
const tracks = await library.list()
mkdirSync(folder, { recursive: true })
let done = 0
for (const t of edition().items) {
  const id = t.id.slice(3)
  const file = path.join(input, id + '.mp4')
  if (!t.listenId || !existsSync(file) || existsSync(path.join(folder, id + '.mp4'))) continue
  const track = tracks.find((s) => s.ready && s.id === t.listenId)
  if (!track) throw Error('Thiếu nhạc nghe thử cho ' + t.name)
  const probe = spawnSync(bin, ['-hide_banner', '-protocol_whitelist', 'file', '-i', file], {
    encoding: 'utf8',
    windowsHide: true,
  })
  const time = probe.stderr?.match(/Duration: (\d+):(\d+):([\d.]+)/)
  const length = time && Number(time[1]) * 3600 + Number(time[2]) * 60 + Number(time[3])
  if (
    !length ||
    Math.abs(t.seconds - length) > 1 ||
    !probe.stderr.includes('Video: h264') ||
    probe.stderr.includes('Audio:')
  )
    throw Error('Kiểm tra video đầu vào ' + t.name)
  if (length > 50 || (track.seconds && track.seconds < length))
    throw Error('Đoạn nhạc ngắn hơn mẫu ' + t.name)
  const audio = await library.clip(track.id)
  const dest = path.join(folder, id + '-' + track.id + '.mp4')
  const partial = dest + '.tmp'
  const result = spawnSync(
    bin,
    [
      '-v',
      'error',
      '-nostdin',
      '-y',
      '-protocol_whitelist',
      'file',
      '-i',
      file,
      '-f',
      'mp3',
      '-i',
      'pipe:0',
      '-map',
      '0:v:0',
      '-map',
      '1:a:0',
      '-map_metadata',
      '-1',
      '-c:v',
      'copy',
      '-c:a',
      'aac',
      '-b:a',
      '160k',
      '-af',
      `atrim=duration=${length},loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,afade=t=in:d=0.06,afade=t=out:st=${length - 0.45}:d=0.45`,
      '-t',
      String(length),
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      partial,
    ],
    { input: audio, windowsHide: true }
  )
  // FFmpeg stops reading the longer MP3 when the video ends. On Windows stdin can report EOF after a successful encode.
  if (result.status !== 0 || (result.error && !['EOF', 'EPIPE'].includes(result.error.code))) {
    throw result.error || Error(result.stderr.toString())
  }
  renameSync(partial, dest)
  done++
}
console.log(done, 'bản nghe thử đã ghép nhạc từ thư viện')
