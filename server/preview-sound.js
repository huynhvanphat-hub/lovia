import path from 'node:path'
import { readFileSync, existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { parseShare } from './template-links.js'

const directory = fileURLToPath(new URL('../public/previews/', import.meta.url))

export function previewKey(link) {
  return /^(cc|tt)_\d+$/.test(link.key)
    ? link.key
    : 'short_' + createHash('sha256').update(link.url).digest('hex').slice(0, 16)
}

// Require the URL, manifest key and exported filename to identify the same template.
export function publishedPreviews(folder = directory) {
  const previews = new Map()
  let index
  try {
    index = JSON.parse(readFileSync(path.join(folder, 'templates.json'), 'utf8'))
  } catch {
    return previews
  }
  for (const [key, entry] of Object.entries(index || {})) {
    const file = /^\/previews\/((?:(?:cc|tt)_\d{15,22}|short_[a-f0-9]{16})-[a-f0-9]{16}\.mp4)$/.exec(
      entry?.preview_url
    )?.[1]
    if (!file?.startsWith(key + '-') || !existsSync(path.join(folder, file))) continue
    try {
      const link = parseShare(entry.url)
      if (previewKey(link) === key) previews.set(link.url, entry.preview_url)
    } catch {
      /* Ignore invalid entries without disabling unrelated cards. */
    }
  }
  return previews
}

export function legacyMix(url) {
  return /^\/capcut\/\d{17,20}-\d{2}\.mp4(?:[?#].*)?$/i.test(url)
}

export function silentPreview(id, url) {
  const match = /^cc_(\d{17,20})$/.exec(id)
  return match && url?.endsWith('/' + match[1]) ? '/capcut/' + match[1] + '.mp4' : null
}

export function previewSound(folder = directory) {
  return {
    describe(items) {
      const previews = publishedPreviews(folder)
      return items.map(({ playback, listenId, ...item }) => {
        // Only the media explicitly approved on an official card may play here.
        if (item.media_url || item.preview?.startsWith('https://')) {
          const movie = /\.mp4(?:$|[?#])/i.test(item.media_url)
          const preview = movie ? item.media_url : item.preview
          return {
            ...item,
            preview,
            audio_url: movie ? null : item.media_url,
            playback: { url: preview, track: null },
          }
        }
        const url = previews.get(item.url)
        if (url) return { ...item, preview: url, playback: { url, track: null } }
        if (legacyMix(item.preview) || /^\/previews\/(?:cc|tt|short)_/.test(item.preview))
          return { ...item, preview: silentPreview(item.id, item.url) }
        return item
      })
    },
    file(id) {
      if (!/^cc_\d{17,20}$/.test(id)) return
      for (const url of publishedPreviews(folder).values()) {
        if (url.startsWith('/previews/' + id + '-')) return path.join(folder, path.basename(url))
      }
    },
  }
}
