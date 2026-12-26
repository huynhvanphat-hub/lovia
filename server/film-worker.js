import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { readFile } from 'node:fs/promises'
import { workerData, parentPort } from 'node:worker_threads'
import { createCanvas, loadImage } from '@napi-rs/canvas'
import ffmpeg from 'ffmpeg-static'
import sharp from 'sharp'
import { compositor, preparePhoto, captionStyle } from '../shared/compositor.js'
import { filmFor } from '../shared/films.js'

async function photo(file, film, limit) {
  try {
    const input = sharp(await readFile(file.path), { limitInputPixels: 50_000_000, failOn: 'error' })
    const info = await input.metadata()
    if (!['jpeg', 'webp', 'png'].includes(info.format) || (info.pages ?? 1) !== 1) throw new Error()
    const bytes = await input
      .rotate()
      .resize(limit, limit, { fit: 'inside', withoutEnlargement: true })
      .png()
      .toBuffer()
    return preparePhoto(createCanvas, await loadImage(bytes), film, limit)
  } catch {
    throw new Error('Không đọc được ảnh. Hãy dùng ảnh JPG, PNG hoặc WebP tĩnh, tối đa 50 megapixel.')
  }
}

export async function encodeFilm(
  { id, files, width = 720, height = 1280, output, soundtrack = [], poster },
  progress = () => {}
) {
  const film = filmFor(id)
  const fps = 30
  const frames = Math.round(film.duration * fps)
  const canvas = createCanvas(width, height)
  const ctx = canvas.getContext('2d')
  const photos = []
  for (const file of files.photos) photos.push(await photo(file, film, Math.ceil(height * 1.25)))
  const caption = files.overlay ? await loadImage(await readFile(files.overlay[0].path)) : null
  const paint = compositor(canvas, photos, film, createCanvas)
  if (poster) {
    paint(film.poster)
    await sharp(canvas.toBuffer('image/png')).webp({ quality: 92 }).toFile(poster)
  }
  const audio = soundtrack.length
    ? [
        ...soundtrack,
        '-map',
        '0:v',
        '-map',
        '1:a:0',
        '-af',
        'afade=t=out:st=' + (film.duration - 0.65) + ':d=0.65',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
      ]
    : ['-an']
  const child = spawn(
    process.env.FFMPEG_PATH || ffmpeg,
    [
      '-v',
      'error',
      '-y',
      '-f',
      'rawvideo',
      '-pixel_format',
      'rgba',
      '-video_size',
      width + 'x' + height,
      '-framerate',
      String(fps),
      '-i',
      'pipe:0',
      ...audio,
      '-t',
      String(film.duration),
      '-map_metadata',
      '-1',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-threads',
      '4',
      '-preset',
      'veryfast',
      '-crf',
      poster ? '23' : '18',
      '-movflags',
      '+faststart',
      output,
    ],
    { windowsHide: true, timeout: 240000, stdio: ['pipe', 'ignore', 'pipe'] }
  )
  const done = once(child, 'close').catch(() => [-1])
  child.stderr.resume()
  child.stdin.on('error', () => {}) // An encoder failure also rejects the pending write.
  try {
    let last = 0
    for (let i = 0; i < frames; i++) {
      paint(i / fps)
      if (caption) {
        const { opacity, scale } = captionStyle(film, i / fps)
        ctx.globalAlpha = opacity
        ctx.drawImage(
          caption,
          ((1 - scale) * width) / 2,
          ((1 - scale) * height) / 2,
          width * scale,
          height * scale
        )
        ctx.globalAlpha = 1
      }
      // Wait before drawing again. data() points at mutable Skia memory.
      await new Promise((resolve, reject) =>
        child.stdin.write(canvas.data(), (e) => (e ? reject(e) : resolve()))
      )
      const value = 5 + Math.floor((93 * i) / frames)
      if (value !== last) progress((last = value))
    }
    child.stdin.end()
    if ((await done)[0] !== 0) throw new Error()
  } catch {
    child.stdin.destroy()
    child.kill()
    await done
    throw new Error('Không thể kết xuất mẫu. Kiểm tra FFmpeg và tệp nhạc.')
  }
}
if (parentPort && workerData?.job) {
  try {
    await encodeFilm(workerData.job, (progress) => parentPort.postMessage({ progress }))
    parentPort.postMessage({ ready: true })
  } catch (error) {
    parentPort.postMessage({ error: error.message })
  }
}
