import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { existsSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import ffmpeg from 'ffmpeg-static'

const run = promisify(execFile)
const bin = process.env.FFMPEG_PATH || ffmpeg
const opts = { windowsHide: true, timeout: 180000, maxBuffer: 2 ** 20 }
const input = (file) => ['-protocol_whitelist', 'file', '-i', file]
const base = ['-hide_banner', '-nostdin', '-xerror', '-nostats']
const localTool = resolve('.tmp/yt-dlp')
const pip = !process.env.YT_DLP_PATH && existsSync(resolve(localTool, 'yt_dlp/__main__.py'))

export function videoArgs(url, output) {
  // Only request an independent picture stream. No combined format fallback.
  return [
    '--ignore-config',
    '--no-plugin-dirs',
    '--no-playlist',
    '--no-cache-dir',
    '--no-progress',
    '--socket-timeout',
    '8',
    '--retries',
    '1',
    '--extractor-retries',
    '0',
    '--max-filesize',
    '80M',
    '--no-part',
    '--no-overwrites',
    '-f',
    'bv[acodec=none][protocol=https][ext=mp4][height<=1920]',
    '-o',
    output,
    '--',
    url,
  ]
}
export async function downloadPicture(url, output) {
  const args = videoArgs(url, output)
  try {
    await run(
      pip ? 'python' : process.env.YT_DLP_PATH || 'yt-dlp',
      pip ? ['-m', 'yt_dlp', ...args] : args,
      {
        ...opts,
        timeout: 60000,
        env: pip ? { ...process.env, PYTHONPATH: localTool } : process.env,
      }
    )
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Chưa cài yt-dlp')
    if (e.killed) throw Error('Hết thời gian tải')
    const reason = e.stderr || ''
    if (/Unsupported URL/i.test(reason)) throw Error('yt-dlp chưa hỗ trợ link')
    if (/format is not available|no video formats/i.test(reason))
      throw Error('Không có luồng hình tách riêng')
    if (/login|sign in|cookies/i.test(reason)) throw Error('Trang yêu cầu đăng nhập')
    const http = reason.match(/HTTP Error \d{3}/)?.[0]
    throw Error(http || 'yt-dlp không đọc được video công khai')
  }
  if (!existsSync(output) || !statSync(output).size) throw Error('Không có dữ liệu video hoặc vượt 80 MB')
}

// Bare <key>.mp4 files may be video-only exports waiting for a matching audio file.
export async function inspectSource(file, full = false) {
  const { stderr } = await run(
    bin,
    [...base, ...input(file), '-map', '0:v:0', ...(full ? [] : ['-frames:v', '1']), '-f', 'null', '-'],
    opts
  )
  if (!/frame=\s*[1-9]/.test(stderr)) throw Error('Video không có hình đọc được')
  return { hasAudio: /Stream #0:\d+[^\n]*Audio:/.test(stderr) }
}

export async function verifyPreview(file) {
  const { stderr } = await run(
    bin,
    [...base, ...input(file), '-map', '0:v:0', '-map', '0:a:0', '-af', 'volumedetect', '-f', 'null', '-'],
    opts
  )
  const volume = Number(stderr.match(/max_volume:\s*(-?[\d.]+)/)?.[1])
  if (
    !(volume > -65) ||
    !/Video: h264/.test(stderr) ||
    !/Audio: aac/.test(stderr) ||
    !/frame=\s*[1-9]/.test(stderr)
  )
    throw Error('MP4 thiếu hình hoặc âm thanh nghe được')
}

export async function compress(video, audio, output) {
  const inputs = [...input(video), ...(audio ? input(audio) : [])]
  const encode = (codec) =>
    run(
      bin,
      [
        ...base,
        '-n',
        ...inputs,
        '-map',
        '0:v:0',
        '-map',
        audio ? '1:a:0' : '0:a:0',
        '-map_metadata',
        '-1',
        '-map_chapters',
        '-1',
        '-vf',
        "scale=w='min(iw,540)':h='min(ih,960)':force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1",
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '24',
        '-maxrate',
        '1250k',
        '-bufsize',
        '2500k',
        '-fpsmax',
        '30',
        '-pix_fmt',
        'yuv420p',
        ...codec,
        '-movflags',
        '+faststart',
        output,
      ],
      opts
    )
  try {
    if (audio) {
      const duration = async (file) => {
        const { stderr } = await run(
          bin,
          [...base, ...input(file), '-t', '0.1', '-c', 'copy', '-f', 'null', '-'],
          opts
        )
        const m = stderr.match(/Duration: (\d+):(\d+):([\d.]+)/)
        if (!m) throw Error('Không đọc được thời lượng nguồn')
        return +m[1] * 3600 + +m[2] * 60 + +m[3]
      }
      if (Math.abs((await duration(video)) - (await duration(audio))) > 0.5)
        throw Error('Thời lượng tiếng lệch hình quá 0,5 giây')
    }
    // Keep AAC packets intact. Convert other input codecs for iOS/Android compatibility.
    const { stderr } = await run(
      bin,
      [...base, ...input(audio || video), '-map', '0:a:0', '-t', '0.1', '-c:a', 'copy', '-f', 'null', '-'],
      opts
    )
    await encode(
      /Output #0,[\s\S]*Audio: aac\b/.test(stderr) ? ['-c:a', 'copy'] : ['-c:a', 'aac', '-b:a', '128k']
    )
    await verifyPreview(output)
  } catch (e) {
    if (e.code === 'ENOENT') throw Error('Không tìm thấy FFmpeg')
    if (e.stderr) throw Error('FFmpeg không đọc được hình hoặc tiếng của bản gốc')
    throw e
  }
}
