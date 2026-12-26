import { Worker } from 'node:worker_threads'
import { filmFor } from '../shared/films.js'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'
import ffmpeg from 'ffmpeg-static'
import { sizes, tones, transitions, motions, overlap } from '../shared/options.js'
import { builtIns, maxMusicSeconds } from '../shared/music.js'
import { HttpError, input } from './places.js'

export function settings(body, references = new Map()) {
  const film = filmFor(body.film)
  if ((body.film && !film) || (film && body.ratio !== '9:16'))
    throw new HttpError(400, 'Mẫu dựng không hợp lệ.')
  const reference = film && references.get(body.film)
  if (body.music === 'reference' && !reference) throw new HttpError(400, 'Không tìm thấy nhạc gốc của mẫu.')
  const { ratio, transition, tone, motion, music } = body
  const seconds = Number(body.seconds)
  for (const [value, choices] of [
    [ratio, sizes],
    [transition, transitions],
    [tone, tones],
    [motion, motions],
  ]) {
    if (typeof value !== 'string' || !Object.hasOwn(choices, value))
      throw new HttpError(400, 'Tùy chọn video không hợp lệ.')
  }
  if (
    !Number.isInteger(seconds) ||
    seconds < 1 ||
    seconds > 6 ||
    typeof music !== 'string' ||
    !['silent', 'reference', 'custom', ...Object.keys(builtIns)].includes(music)
  ) {
    throw new HttpError(400, 'Thời lượng hoặc âm thanh không hợp lệ.')
  }
  return {
    ...(film ? { film: body.film, reference } : {}),
    title: input(body.title, 80),
    ratio,
    transition,
    tone,
    motion,
    music,
    seconds,
  }
}

async function prepare(file, dest, width, height, mode = 'cover') {
  try {
    // Buffer input prevents libvips from keeping source files open on Windows.
    const img = sharp(await readFile(file.path), { limitInputPixels: 50_000_000, failOn: 'error' })
    const info = await img.metadata()
    if (!['jpeg', 'png', 'webp'].includes(info.format) || (info.pages ?? 1) !== 1) throw new Error()
    const resized = img.clone().rotate().resize(width, height, { fit: 'cover', position: 'centre' })
    if (mode === 'fit') {
      const foreground = await img.rotate().resize(width, height, { fit: 'inside' }).png().toBuffer()
      await resized
        .blur(48)
        .modulate({ brightness: 0.72 })
        .composite([{ input: foreground, gravity: 'centre' }])
        .jpeg({ quality: 94 })
        .toFile(dest)
    } else if (mode === 'overlay') await resized.png().toFile(dest)
    else await resized.flatten().jpeg({ quality: 94 }).toFile(dest)
  } catch {
    throw new Error('Ảnh không đọc được. Hãy chọn JPG, PNG hoặc WebP tĩnh, tối đa 50 megapixel.')
  }
}

async function musicInput(music, audio) {
  if (music === 'silent') return []
  if (Object.hasOwn(builtIns, music))
    return ['-stream_loop', '-1', '-i', path.resolve('public', music + '.mp3')]
  const header = (await readFile(audio.path)).subarray(0, 12)
  const wav = header.toString('ascii', 0, 4) === 'RIFF' && header.toString('ascii', 8, 12) === 'WAVE'
  const mp3 = header.toString('ascii', 0, 3) === 'ID3' || (header[0] === 255 && (header[1] & 224) === 224)
  if (!wav && !mp3) throw new Error('Hãy dùng tệp nhạc MP3 hoặc WAV.')
  // Force a local audio demuxer. Uploaded playlists and URLs are never opened.
  return ['-protocol_whitelist', 'file', '-f', wav ? 'wav' : 'mp3', '-i', audio.path]
}

function encode(args, duration, onProgress) {
  return new Promise((resolve, reject) => {
    const proc = spawn(process.env.FFMPEG_PATH || ffmpeg, args, {
      windowsHide: true,
      timeout: 240000,
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    proc.stderr.resume()
    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk) => {
      const time = chunk.match(/out_time_us=(\d+)/)
      if (time) onProgress(Math.min(98, 12 + Math.floor((86 * Number(time[1])) / 1e6 / duration)))
    })
    proc.once('error', () => reject(new Error('Không khởi động được FFmpeg. Kiểm tra FFMPEG_PATH.')))
    proc.once('close', (code) =>
      code === 0
        ? resolve()
        : reject(new Error('Không xuất được video. Hãy kiểm tra tệp nhạc hoặc thử lại với ít ảnh hơn.'))
    )
  })
}

async function filmJob({ folder, output, files, options }, onProgress) {
  const soundtrack =
    options.music === 'reference'
      ? ['-i', options.reference]
      : await musicInput(options.music, files.audio?.[0])
  const job = { id: options.film, output, files: { photos: files.photos }, soundtrack }
  if (files.overlay) {
    const png = path.join(folder, 'caption.png')
    await prepare(files.overlay[0], png, 720, 1280, 'overlay')
    job.files.overlay = [{ path: png }]
  }
  // Keep the event loop available to serve previews and progress during CPU-heavy renders.
  await new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./film-worker.js', import.meta.url), { workerData: { job } })
    let ready = false
    worker.on('message', (msg) => {
      if (msg.error) reject(new Error(msg.error))
      if (msg.progress) onProgress(msg.progress)
      if (msg.ready) ready = true
    })
    worker.once('error', () => reject(new Error('Không thể khởi động bộ dựng mẫu.')))
    worker.once('exit', (code) =>
      code === 0 && ready ? resolve() : reject(new Error('Quá trình dựng bị gián đoạn.'))
    )
  })
}
export async function render({ folder, output, files, options }, onProgress) {
  const { ratio, seconds, transition, tone, motion, music } = options
  const [w, h] = sizes[ratio]
  if (options.film) return filmJob({ folder, output, files, options }, onProgress)
  const fps = 30
  const photos = files.photos
  const duration = seconds * photos.length
  const args = ['-nostdin', '-v', 'error', '-progress', 'pipe:1', '-filter_complex_threads', '2']
  const filters = []
  const mix = transition === 'cut' ? 0 : overlap
  for (const [i, file] of photos.entries()) {
    const jpg = path.join(folder, i + '.jpg')
    await prepare(file, jpg, w * 2, h * 2, motion)
    args.push('-threads', '1', '-i', jpg)
    // Additional frames at each boundary keep the output at exactly N * seconds.
    const frames = fps * (seconds + (i < photos.length - 1 ? mix : 0))
    const hit = 'pow((1+cos(2*PI*on/15))/2,2)'
    const x = motion === 'shake' ? 'iw*0.006*sin(PI*on/15)*' + hit : '0'
    const y = motion === 'shake' ? 'ih*0.004*cos(PI*on/15)*' + hit : '0'
    const zoom = {
      shake: '1.035+0.04*' + hit,
      bounce: '1.02+0.032*cos(PI*on/15)*cos(PI*on/15)',
      in: '1+0.1*on/' + frames,
      out: '1.1-0.1*on/' + frames,
      still: '1',
      fit: '1',
    }[motion]
    filters.push(
      `[${i}:v]format=yuv444p,zoompan=z='${zoom}':x='iw/2-iw/zoom/2+${x}':y='ih/2-ih/zoom/2+${y}':d=${frames}:s=${w}x${h}:fps=${fps},setsar=1,settb=AVTB[p${i}]`
    )
    onProgress(Math.round(((i + 1) / photos.length) * 11))
  }
  let stream = 'p0'
  for (let i = 1; i < photos.length; i++) {
    const join = mix
      ? `xfade=transition=${transition}:duration=${mix}:offset=${i * seconds}`
      : 'concat=n=2:v=1:a=0'
    filters.push(`[${stream}][p${i}]${join}[join${i}]`)
    stream = 'join' + i
  }
  const grade = {
    cool: 'colorbalance=rm=-0.08:gm=0.02:bm=0.1',
    natural: 'null',
    mono: 'hue=s=0',
    warm: 'colorbalance=rm=0.06:gm=0.01:bm=-0.06',
  }[tone]
  filters.push(`[${stream}]${grade},format=yuv420p[graded]`)
  let outputVideo = 'graded'
  let next = photos.length
  if (files.overlay) {
    const png = path.join(folder, 'title.png')
    await prepare(files.overlay[0], png, w, h, 'overlay')
    args.push('-i', png)
    filters.push(`[graded][${next++}:v]overlay=0:0:repeatlast=1[captioned]`)
    outputVideo = 'captioned'
  }
  args.push(
    ...(await musicInput(music, files.audio?.[0])),
    '-filter_complex',
    filters.join(';'),
    '-map',
    '[' + outputVideo + ']'
  )
  if (music !== 'silent') {
    args.push(
      '-map',
      next + ':a:0',
      '-af',
      `atrim=duration=${maxMusicSeconds},afade=t=out:st=${Math.min(maxMusicSeconds, duration) - 0.8}:d=0.8`,
      '-c:a',
      'aac',
      '-b:a',
      '160k'
    )
  }
  args.push(
    '-map_metadata',
    '-1',
    '-t',
    String(duration),
    '-r',
    String(fps),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-threads',
    '4',
    '-preset',
    'veryfast',
    '-crf',
    '20',
    '-movflags',
    '+faststart',
    output
  )
  await encode(args, duration, onProgress)
}
