import { createHash } from 'node:crypto'
import sharp from 'sharp'
import { parseShare } from './template-links.js'

// Follow share redirects manually. Only platform pages and their public image CDNs
// can receive a request. Never forward user headers, cookies or media_url.
function trustedImage(value) {
  const url = new URL(value)
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !/(^|\.)(ibyteimg\.com|capcut\.com|capcutcdn\.com|tiktokcdn(?:-us|-eu)?\.com|tiktokv\.com|byteoversea\.com|tiktok\.com)$/i.test(
      url.hostname
    )
  )
    throw Error('Unexpected image host')
  return url.href
}

async function read(response, limit) {
  const parts = []
  let size = 0
  for await (const part of response.body) {
    size += part.length
    if (size > limit) throw Error('Cover response too large')
    parts.push(part)
  }
  return Buffer.concat(parts)
}

function openGraph(html) {
  for (const tag of html.match(/<meta\b[^>]{1,8192}>/gi) || []) {
    if (!/\b(?:property|name)\s*=\s*["'](?:og:image(?::secure_url)?|twitter:image)["']/i.test(tag)) continue
    const value = tag.match(/\bcontent\s*=\s*["']([^"']+)["']/i)?.[1]
    if (value) return value.replace(/&(?:amp|#38|#x26);/gi, '&')
  }
}

async function imageSource(link, get) {
  let page = link
  for (let n = 0; n < 5; n++) {
    if (page.source === 'TikTok' && page.key.startsWith('tt_')) {
      try {
        const info = await get('https://www.tiktok.com/oembed?' + new URLSearchParams({ url: page.url }))
        if (info.ok) {
          const data = JSON.parse((await read(info, 128 * 1024)).toString())
          if (data.thumbnail_url) return trustedImage(data.thumbnail_url)
        } else await info.body?.cancel()
      } catch {
        // A public page may have OG data even when oEmbed is unavailable.
      }
    }
    const response = await get(page.url)
    if (response.ok) return openGraph((await read(response, 2 * 1024 * 1024)).toString())
    await response.body?.cancel()
    const location = response.headers.get('location')
    if (!location || response.status < 300 || response.status >= 400) return
    const next = parseShare(new URL(location, page.url).href)
    if (next.source !== link.source || next.url === page.url) return
    page = next
  }
}

export async function fetchCover(value, request = fetch) {
  const signal = AbortSignal.timeout(5500)
  const get = (url) => request(url, { method: 'GET', redirect: 'manual', signal })
  try {
    let source = await imageSource(parseShare(value), get)
    for (let n = 0; source && n < 3; n++) {
      const response = await get(trustedImage(source))
      if (
        response.ok &&
        /^image\/(jpe?g|webp|png|avif)(?:;|$)/i.test(response.headers.get('content-type'))
      ) {
        const raw = await read(response, 5 * 1024 * 1024)
        const image = sharp(raw, { limitInputPixels: 16000000 })
        const { format } = await image.metadata()
        if (!['jpeg', 'png', 'webp', 'heif'].includes(format)) return null
        return await image
          .rotate()
          .resize(360, 560, { fit: 'inside', withoutEnlargement: true })
          .webp({ quality: 82 })
          .toBuffer()
      }
      await response.body?.cancel()
      const location = response.headers.get('location')
      if (!location || response.status < 300 || response.status >= 400) break
      source = new URL(location, source).href
    }
  } catch {
    // Expired, private and unavailable shares still belong in the list.
  }
  return null
}

export function communityCovers(data, request) {
  const pending = new Map()
  async function update(value) {
    const links = data.templateLinks
    const cutoff = Date.now() - 24 * 60 * 60 * 1000
    try {
      const rows = await links.missingCovers(value, cutoff)
      for (const { id, url } of rows) {
        if (!pending.has(id)) {
          const task = fetchCover(url, request)
            .then((image) => {
              const path = image
                ? '/api/template-covers/' + createHash('sha256').update(image).digest('hex') + '.webp'
                : null
              return links.setCover(id, path, image, Date.now())
            })
            .finally(() => pending.delete(id))
          pending.set(id, task)
        }
        await pending.get(id)
      }
    } catch (error) {
      console.warn('Lovia community cover', error.code || error.name)
    }
  }
  return update
}
