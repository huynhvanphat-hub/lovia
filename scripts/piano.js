// Original eight-bar accompaniment. Regenerate with node scripts/piano.js.
import { execFileSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
const rate = 44100,
  beat = 0.75,
  length = rate * 24
const track = new Float32Array(length)
function note(key, at, volume, decay) {
  const freq = 440 * 2 ** ((key - 69) / 12)
  for (let i = 0; i < 4 * rate; i++) {
    const t = i / rate
    const p = 2 * Math.PI * freq * t
    const env = (1 - Math.exp(-100 * t)) * Math.exp(-decay * t)
    const value =
      Math.sin(p) +
      0.29 * Math.sin(2.001 * p) * Math.exp(-3 * t) +
      0.11 * Math.sin(3.003 * p) * Math.exp(-4 * t)
    const index = Math.round(at * beat * rate + i)
    track[index % length] += value * env * volume
    track[(index + 14800) % length] += value * env * volume * 0.14
  }
}
const chords = [
  [41, 53, 60, 64, 69],
  [43, 55, 62, 65, 71],
  [40, 52, 59, 64, 67],
  [45, 57, 60, 64, 71],
  [41, 53, 60, 64, 69],
  [43, 55, 62, 67, 71],
  [36, 55, 60, 64, 72],
  [36, 55, 59, 62, 67],
]
const tune = [
  [76, 79, 81],
  [79, 74, 71],
  [76, 74, 72],
  [71, 72, 76],
  [81, 79, 76],
  [74, 71, 67],
  [72, 76, 79],
  [76, 74, 67],
]
chords.forEach((c, b) => {
  note(c[0], b * 4, 0.16, 1.05)
  ;[1, 2, 3, 2, 4, 2, 3, 2].forEach((n, k) => note(c[n], b * 4 + k / 2, 0.095, 1.95))
  tune[b].forEach((n, k) => note(n, b * 4 + [0, 1.5, 2.5][k], 0.125, 1.6))
})
execFileSync(
  ffmpeg,
  [
    '-loglevel',
    'error',
    '-f',
    'f32le',
    '-ar',
    String(rate),
    '-i',
    'pipe:0',
    '-b:a',
    '160k',
    '-y',
    'public/piano.mp3',
  ],
  { input: Buffer.from(track.buffer), windowsHide: true }
)
