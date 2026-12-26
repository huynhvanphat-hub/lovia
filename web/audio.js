import { highlight, maxMusicSeconds } from '../shared/music.js'

// Keep full local songs in the browser. Export only the chosen part as 16-bit PCM.
export async function decodeMusic(file) {
  if (file.size > 120 * 1024 * 1024) throw new Error('Bản thu vượt quá 120 MB.')
  const context = new OfflineAudioContext(2, 1, 44100)
  const audio = await context.decodeAudioData(await file.arrayBuffer())
  if (!audio.length) throw new Error('Tệp nhạc trống.')
  return audio
}

export function peakWindow(audio, duration, manual) {
  const length = Math.min(maxMusicSeconds, duration || maxMusicSeconds, audio.duration)
  const last = Math.max(0, audio.duration - length)
  const start =
    manual == null ? highlight(audio.getChannelData(0), audio.sampleRate, length) : Math.min(last, manual)
  return { start, length, last }
}

export function extract(audio, { start, length }) {
  const rate = audio.sampleRate
  const first = Math.floor(start * rate)
  const frames = Math.min(audio.length - first, Math.floor(length * rate))
  const channels = Array.from({ length: Math.min(audio.numberOfChannels, 2) }, (_, i) =>
    audio.getChannelData(i)
  )
  const bytes = 2 * channels.length,
    size = frames * bytes
  const wav = new ArrayBuffer(44 + size)
  const data = new DataView(wav)
  const tag = (at, s) => {
    for (let i = 0; i < s.length; i++) data.setUint8(at + i, s.charCodeAt(i))
  }
  tag(0, 'RIFF')
  data.setUint32(4, 36 + size, true)
  tag(8, 'WAVEfmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, channels.length, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * bytes, true)
  data.setUint16(32, bytes, true)
  data.setUint16(34, 16, true)
  tag(36, 'data')
  data.setUint32(40, size, true)
  for (let i = 0; i < frames; i++) {
    for (let j = 0; j < channels.length; j++) {
      const value = channels[j][first + i]
      data.setInt16(44 + i * bytes + j * 2, Math.round(Math.max(-1, Math.min(1, value)) * 32767), true)
    }
  }
  return new Blob([wav], { type: 'audio/wav' })
}
