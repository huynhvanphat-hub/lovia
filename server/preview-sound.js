import path from 'node:path'
import { readdirSync } from 'node:fs'
import { songs } from '../shared/music.js'

// Only published templates can be requested. A supplied original takes precedence over a local mix.
export function previewSound(dir = 'music') {
  const folder = path.resolve(dir, 'capcut')
  function files() {
    const map = new Map()
    let entries
    try {
      entries = readdirSync(folder, { withFileTypes: true })
    } catch (err) {
      if (err.code === 'ENOENT') return map
      throw err
    }
    for (const file of entries) {
      if (!file.isFile()) continue
      const match = /^(\d{17,20})(?:-(\d\d))?\.mp4$/.exec(file.name)
      if (!match) continue
      const [, id, track] = match
      const song = songs.find((s) => s.id === track)
      const key = 'cc_' + id
      if (track && (!song || map.has(key))) continue
      map.set(key, { path: path.join(folder, file.name), title: song?.title ?? null })
    }
    return map
  }
  return {
    describe(items) {
      if (!items.length) return []
      const available = files()
      return items.map((t) => {
        const entry = available.get(t.id)
        if (!entry || (t.platform && (t.platform !== 'CapCut' || !t.url.endsWith('/' + t.id.slice(3)))))
          return t
        return { ...t, playback: { url: '/api/capcut/' + t.id + '/play', track: entry.title } }
      })
    },
    file(id) {
      return files().get(id)?.path
    },
  }
}
