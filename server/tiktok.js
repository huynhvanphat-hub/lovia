import { links } from './clip-catalog.js'
import { publishedPreviews } from './preview-sound.js'
import { normalize } from '../shared/search.js'
import { input } from './places.js'

import { canonical, reviewArea, reviewQuery, videoUrl } from '../shared/tiktok.js'

export function indexedClips(q) {
  const terms = normalize(q)
    .replace(/[^a-z0-9_.]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(
      (x) => x && !['mau', 'capcut', 'tiktok', 'video', 'clip', 'edit', 'template', 'trend'].includes(x)
    )
  return links
    .map((clip) => {
      const words = new Set(normalize(clip.tags + ' ' + clip.author).split(' '))
      const score = terms.filter((word) => words.has(word)).length
      return { clip, score }
    })
    .filter((x) => !terms.length || x.score >= Math.ceil(terms.length * 0.55))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.clip)
}

// A review must mention the venue and its street or neighbourhood. Avoid matching a different branch.
export function placeVideoSearch(key, request = fetch) {
  return async (body, signal) => {
    if (!key) return []
    const name = input(body?.name, 160)
    const address = input(body?.address, 350)
    const clean = (s) => normalize(s).replace(/[^a-z0-9]/g, '')
    const venue = clean(name.replace(/^(?:nhà hàng|quán cà phê|khách sạn)\s+/i, ''))
    const local = address
      .split(',')
      .map((s) => reviewArea(s).replace(/^(phường|quận|xã|huyện|hẻm)\s+/i, ''))
      .map(clean)
      .filter((s) => s.length >= 4)
    if (venue.length < 3 || !local.length) return []
    const branch = local.length > 1 ? local.slice(0, -1) : local
    try {
      const url = new URL('https://api.search.brave.com/res/v1/videos/search')
      url.search = new URLSearchParams({
        q: 'site:tiktok.com ' + reviewQuery(name, address),
        count: '12',
        safesearch: 'strict',
        search_lang: 'vi',
      })
      const res = await request(url, {
        headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.any([signal, AbortSignal.timeout(5000)]),
      })
      if (!res.ok) return []
      const videos = new Set()
      for (const row of (await res.json()).results ?? []) {
        const clip = canonical(row.url)
        const caption = clean([row.title, row.description].join(' '))
        if (!clip || !caption.includes(venue) || !branch.some((a) => caption.includes(a))) continue
        if (/review|trainghiem|checkin|danhgia|khampha/.test(caption)) videos.add(videoUrl(clip))
      }
      return [...videos].slice(0, 3)
    } catch {
      return []
    }
  }
}

export function tiktokSearch(key, request = fetch) {
  return async function search(raw, home = false) {
    const query = input(raw)
    const direct = canonical(query)
    let clips = direct
      ? [links.find((c) => c.id === direct.id && c.author === direct.author) ?? direct]
      : home
        ? links.slice(0, 5)
        : indexedClips(query)
    let source = direct ? 'link' : 'selection'
    if (key && !direct) {
      try {
        const url = new URL('https://api.search.brave.com/res/v1/videos/search')
        url.search = new URLSearchParams({
          q: 'site:tiktok.com ' + query + ' mẫu CapCut ảnh đôi -#aivideo -#aifilter',
          count: '16',
          safesearch: 'strict',
          search_lang: 'vi',
          freshness: 'pm',
        })
        const res = await request(url, {
          headers: { 'X-Subscription-Token': key, Accept: 'application/json' },
          signal: AbortSignal.timeout(6500),
          redirect: 'error',
        })
        if (!res.ok) throw new Error()
        const results = (await res.json()).results
          .filter(
            (r) =>
              !/(?:^|[^a-z0-9])(?:ai|aivideo|aifilter|aigenerated|aiart|aitrend|aichallenge|veo[23]?|sora[2]?|tri tue nhan tao)(?:$|[^a-z0-9])/.test(
                normalize([r.title, r.description].join(' '))
              )
          )
          .map((r) => canonical(r.url))
          .filter(Boolean)
        if (results.length) {
          source = 'brave'
          clips = results
        }
      } catch {
        source = 'fallback'
      }
    }
    const unique = [...new Map(clips.map((c) => [c.id, c])).values()].slice(0, 10)
    const previews = publishedPreviews()
    return {
      source,
      clips: unique.map(({ author, id }) => ({
        author,
        id,
        url: videoUrl({ author, id }),
        preview_url: previews.get(videoUrl({ author, id })),
        player: 'https://www.tiktok.com/player/v1/' + id + '?autoplay=0&description=1&music_info=1&rel=0',
      })),
    }
  }
}
