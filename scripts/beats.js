// Original instrumental loops in 4/4. The kick lands every 12 video frames at 120 BPM.
import { execFileSync } from 'node:child_process'
import ffmpeg from 'ffmpeg-static'
const rate = 44100
const radians = 2 * Math.PI
let seed = 137
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
for (const kind of ['pulse', 'sunshine', 'midnight']) {
  const club = kind === 'pulse',
    mellow = kind === 'midnight'
  const beat = mellow ? 0.75 : 0.5
  const track = new Float32Array(rate * 32 * beat)
  function add(at, seconds, gain, wave) {
    const base = Math.round(rate * beat * at)
    for (let i = 0; i < rate * seconds; i++) {
      const t = i / rate
      track[(base + i) % track.length] += wave(t) * gain * Math.min(1, 500 * t, 60 * (seconds - t))
    }
  }
  function note(midi, at, length, gain, rich = 0.15) {
    const w = 440 * 2 ** ((midi - 69) / 12) * radians
    add(
      at,
      length,
      gain,
      (t) =>
        Math.exp((-3.6 * t) / length) *
        (Math.sin(t * w) + rich * Math.sin(t * w * 2.002) + 0.12 * Math.sin(t * w * 3.01))
    )
  }
  const chords = mellow
    ? [
        [45, 60, 64, 67],
        [41, 57, 60, 64],
        [48, 55, 59, 64],
        [43, 59, 62, 69],
      ]
    : club
      ? [
          [42, 57, 61, 64],
          [38, 54, 57, 61],
          [45, 57, 61, 64],
          [40, 56, 59, 62],
        ]
      : [
          [48, 60, 64, 67],
          [43, 59, 62, 67],
          [45, 60, 64, 69],
          [41, 57, 60, 65],
        ]
  for (let b = 0; b < 32; b++) {
    const chord = chords[Math.floor(b / 4) % 4]
    if (!mellow || b % 2 === 0)
      add(
        b,
        0.26,
        club ? 0.58 : 0.35,
        (t) => Math.exp(-16 * t) * Math.sin(radians * (51 * t + 2.8 * (1 - Math.exp(-38 * t))))
      )
    if (b % 2 === 1) add(b, 0.17, 0.34, (t) => Math.exp(-20 * t) * (random() + 0.35 * Math.sin(1140 * t)))
    add(b + 0.5, 0.09, 0.21, (t) => Math.exp(-45 * t) * random())
    note(chord[0] - 12, b + (club ? 0.5 : 0), 0.46, club ? 0.34 : 0.19, 0.38)
    if (b % 2 === 0) for (const n of chord.slice(1)) note(n, b, mellow ? 1.9 : 0.65, 0.08)
    const melody = chord[[1, 3, 2, 3, 1, 2, 3, 2][b % 8]] + (mellow ? 0 : 12)
    note(melody, b + (b % 4 === 3 ? 0.25 : 0), 0.62, 0.115, club ? 0.54 : 0.19)
    if (!mellow) note(chord[1 + (b % 3)] + 12, b + 0.5, 0.32, 0.066)
    note(melody, b + 0.75, 0.5, 0.035)
  }
  execFileSync(
    ffmpeg,
    [
      '-v',
      'error',
      '-f',
      'f32le',
      '-ar',
      String(rate),
      '-i',
      'pipe:0',
      '-b:a',
      '144k',
      '-y',
      'public/' + kind + '.mp3',
    ],
    { input: Buffer.from(track.buffer), windowsHide: true }
  )
}
