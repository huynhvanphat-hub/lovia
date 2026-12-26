import { mkdir, readFile, readdir, stat, writeFile, rename } from 'node:fs/promises'
import { promisify } from 'node:util'
import { execFile } from 'node:child_process'
import path from 'node:path'
import ffmpeg from 'ffmpeg-static'
import { songs, highlight } from '../shared/music.js'
import { normalize } from '../shared/search.js'

const source = process.argv[2]
if (!source) throw new Error('Hãy truyền đường dẫn thư mục chứa bản thu.')
const destination = path.resolve('music', 'highlights')
await mkdir(destination, { recursive: true })
const run = promisify(execFile)
const aliases = [
  'thanh do',
  'mashup douyin 7in1|mashup 7in1|vet thuong trong long',
  'mashup 10in1|mashup 10 in 1',
  'co quen ngay thang ben nhau|co quen di ngay thang ben nhau',
  'chac gi anh yeu co ay',
  'xao xuyen',
  'tra cho anh',
  'ngay minh chia tay',
  'mua thu va loi xin loi',
  'song gio',
  'yeu sai nguoi mat ca',
  'tam biet nguoi anh',
  'anh da khong biet cach yeu em',
  'look at me now',
  'ba dung nhau nua|san sang yeu em di thoi',
  'falling in love',
  'nhu anh da thay em',
  'keo bong gon',
  'co gai m52|co gai m 52',
  'thuong qua viet nam',
  'mua doi cho',
  'dem ngay xa em',
  'em se la co dau',
  'le duong',
  'ban doi',
  'noi ta cho em',
  'the he tan vo',
  'so 1 the gioi|so mot the gioi',
]
function match(name) {
  const words = normalize(name)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  const index = aliases.findIndex((keys) =>
    keys.split('|').some((k) => (' ' + words + ' ').includes(' ' + k + ' '))
  )
  if (index !== -1) return songs[index]
  return songs.find((s) => name === s.id + '.mp3' || name === s.id + '.wav')
}
const rate = 8000
// Analyze short frames at 40 Hz. Compare low end, voice and high-frequency
// energy relative to the track itself, plus bass attacks and sustained intensity.
function findPeak(pcm) {
  const n = Math.floor(pcm.length / 200)
  const bass = [],
    mid = [],
    air = [],
    attacks = []
  let lo = 0,
    hi = 0
  for (let i = 0; i < n; i++) {
    let b = 0,
      m = 0,
      h = 0
    for (let k = i * 200; k < (i + 1) * 200; k++) {
      const x = pcm[k]
      lo += 0.106 * (x - lo)
      hi += 0.76 * (x - hi)
      b += lo * lo
      m += (hi - lo) ** 2
      h += (x - hi) ** 2
    }
    bass.push(Math.sqrt(b / 200))
    mid.push(Math.sqrt(m / 200))
    air.push(Math.sqrt(h / 200))
    attacks.push(Math.max(0, bass[i] - (bass[i - 1] || 0)) + 0.4 * Math.max(0, air[i] - (air[i - 1] || 0)))
  }
  function relative(values) {
    const sorted = [...values].sort((a, b) => a - b)
    const top = sorted[Math.floor(n * 0.93)] || 1
    return values.map((v) => Math.min(1.25, v / top))
  }
  const b = relative(bass),
    m = relative(mid),
    a = relative(air),
    hit = relative(attacks)
  const score = b.map((v, i) => 0.22 * v + 0.42 * m[i] + 0.21 * a[i] + 0.15 * hit[i])
  // Estimate pulse in the 76-150 BPM range. A whole number of beats fits in 40-48 seconds.
  let period = 20,
    bestPulse = 0
  for (let lag = 16; lag <= 31; lag++) {
    let total = 0
    for (let i = lag; i < n; i++) total += hit[i] * hit[i - lag]
    if (total > bestPulse) {
      bestPulse = total
      period = lag
    }
  }
  const length = Math.min(n / 40, (Math.floor((48 * 40) / (period * 8)) * period * 8) / 40)
  const skip = n > 40 * 75 ? Math.round(40 * 5) : 0
  const coarse = highlight(score.slice(skip, n - skip), 40, length) + skip / 40
  let first = Math.round(40 * coarse)
  let best = -1
  for (let i = Math.max(0, first - 40); i < Math.min(n - length * 40, Math.round(40 * coarse) + 40); i++) {
    const rank = hit[i] + 0.25 * b[i] - 0.004 * Math.abs(i - 40 * coarse)
    if (rank > best) {
      best = rank
      first = i
    }
  }
  return { start: Math.max(0, Math.min(n / 40 - length, first / 40 - 0.05)), length }
}

const names = (await readdir(source, { withFileTypes: true }))
  .filter((f) => f.isFile() && /\.(mp3|wav)$/i.test(f.name))
  .map((f) => f.name)
const matches = new Map()
for (const name of names) {
  const song = match(name)
  if (!song) {
    console.log('Chưa nhận diện:', name)
    continue
  }
  if (matches.has(song.id)) {
    console.log('Trùng số', song.id, name)
    continue
  }
  matches.set(song.id, name)
}
const reportPath = path.join(destination, 'index.json')
const report = await readFile(reportPath, 'utf8')
  .then(JSON.parse)
  .catch(() => ({}))
for (const song of songs) {
  const name = matches.get(song.id)
  if (!name) continue
  const input = path.join(source, name)
  const before = await stat(input)
  const final = path.join(destination, song.id + '.mp3')
  if (Date.now() - before.mtimeMs < 12000 || !before.size) {
    console.log('Đang tải', song.id)
    continue
  }
  if (
    report[song.id]?.verified &&
    report[song.id]?.size === before.size &&
    report[song.id].mtime === before.mtimeMs &&
    (await stat(final).catch(() => null))
  )
    continue
  const args = [
    '-nostdin',
    '-v',
    'error',
    '-protocol_whitelist',
    'file',
    '-f',
    path.extname(name).slice(1).toLowerCase(),
    '-i',
    input,
    '-map',
    '0:a:0',
    '-vn',
  ]
  const decode = (extra) =>
    run(process.env.FFMPEG_PATH || ffmpeg, [...args, ...extra], {
      windowsHide: true,
      timeout: 90000,
      maxBuffer: 65 * 1024 * 1024,
      encoding: 'buffer',
    })
  try {
    const limit = song.id === '09' ? 200 : song.id === '02' ? 1500 : 600
    const { stdout } = await decode([
      '-t',
      String(limit),
      '-ac',
      '1',
      '-ar',
      String(rate),
      '-f',
      'f32le',
      'pipe:1',
    ])
    if (stdout.length < rate * 4 * 10) throw new Error('Audio quá ngắn.')
    const pcm = new Float32Array(stdout.buffer.slice(stdout.byteOffset, stdout.byteOffset + stdout.length))
    const { start, length } = findPeak(pcm)
    const temp = final + '.part'
    await decode([
      '-t',
      String(length),
      '-map_metadata',
      '-1',
      '-af',
      'atrim=start=' +
        start +
        ':duration=' +
        length +
        ',asetpts=PTS-STARTPTS,afade=t=in:d=0.08,afade=t=out:st=' +
        (length - 0.55) +
        ':d=0.55',
      '-ac',
      '2',
      '-ar',
      '44100',
      '-c:a',
      'libmp3lame',
      '-b:a',
      '224k',
      '-f',
      'mp3',
      '-y',
      temp,
    ])
    // Decode the encoded output. Duration metadata alone cannot detect a silent clip.
    const { stdout: decoded } = await run(
      process.env.FFMPEG_PATH || ffmpeg,
      ['-v', 'error', '-i', temp, '-ac', '1', '-ar', '8000', '-f', 's16le', 'pipe:1'],
      { encoding: 'buffer', windowsHide: true, maxBuffer: 1_000_000 }
    )
    const actual = decoded.length / 16000
    let energy = 0
    for (let i = 0; i < decoded.length; i += 2) energy += (decoded.readInt16LE(i) / 32768) ** 2
    const volume = 10 * Math.log10((2 * energy) / decoded.length)
    if (!Number.isFinite(volume) || volume < -55 || actual > 50 || Math.abs(actual - length) > 0.1)
      throw new Error('Đoạn trích im lặng hoặc sai thời lượng.')
    const after = await stat(input)
    if (after.size !== before.size || after.mtimeMs !== before.mtimeMs) continue
    await rename(temp, final)
    report[song.id] = {
      title: song.title,
      start,
      length,
      size: before.size,
      mtime: before.mtimeMs,
      verified: true,
      rmsDB: Number(volume.toFixed(1)),
    }
    await writeFile(reportPath, JSON.stringify(report, null, 2))
    console.log(song.id, song.title, start.toFixed(2), length.toFixed(2))
  } catch (e) {
    console.log('Lỗi khi nhập', song.id, e.code || e.message.slice(0, 100))
    process.exitCode = 1
  }
}
console.log(
  'Đã nhập',
  Object.keys(report).length,
  '/ 28. Còn thiếu',
  songs
    .filter((s) => !report[s.id])
    .map((s) => s.id)
    .join(', ')
)
