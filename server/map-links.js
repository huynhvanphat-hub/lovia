import { createHash } from 'node:crypto'
import { HttpError, input } from './places.js'

const invalid = () => new HttpError(400, 'Hãy dán đường dẫn HTTPS của một địa điểm trên Google Maps.')
const domains = new Set([
  'google.com',
  'www.google.com',
  'maps.google.com',
  'google.com.vn',
  'www.google.com.vn',
  'maps.google.com.vn',
])
function validate(value, base) {
  let url
  try {
    url = new URL(value, base)
  } catch {
    throw invalid()
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port) throw invalid()
  const host = url.hostname
  if (host === 'maps.app.goo.gl' || host === 'goo.gl') {
    const path = host === 'goo.gl' ? /^\/maps\/[a-zA-Z0-9_-]+\/?$/ : /^\/[a-zA-Z0-9_-]+\/?$/
    if (!path.test(url.pathname)) throw invalid()
    return { url, short: true }
  }
  if (
    !domains.has(host) ||
    (!/^\/maps(?:\/|$)/.test(url.pathname) && !(host.startsWith('maps.') && url.pathname === '/'))
  )
    throw invalid()
  return { url, short: false }
}
function coordinatePair(lat, lon) {
  const latitude = Number(lat),
    longitude = Number(lon)
  if (
    !Number.isFinite(latitude) ||
    !Number.isFinite(longitude) ||
    Math.abs(latitude) > 90 ||
    Math.abs(longitude) > 180
  )
    throw new HttpError(400, 'Tọa độ trong liên kết không hợp lệ.')
  return { latitude, longitude }
}
function parse(url, allowText) {
  let path
  try {
    path = decodeURIComponent(url.pathname.replace(/\+/g, ' '))
  } catch {
    throw invalid()
  }
  const values = url.searchParams
  // A place marker (!3d...!4d...) takes priority over the camera centre (@...).
  const data = path + ' ' + (values.get('data') || '')
  let match = [...data.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)(?=!|\/| |$)/g)].at(-1)
  const pair = /^(?:loc:)?\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)(?:\s*\(|$)/i
  const title = path.match(/\/(?:place|search)\/([^/]+)/)?.[1] || ''
  const target = values.get('destination') || values.get('query') || values.get('q') || title
  match ??= target.trim().match(pair)
  let camera = false
  if (!match) {
    match = path.match(/@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)(?:,|\/|$)/) ?? values.get('ll')?.match(pair)
    camera = !!match
  }
  if (!match && allowText && target.trim() && !/^place_id:/i.test(target))
    return { text: target.trim().slice(0, 200) }
  if (!match)
    throw new HttpError(
      422,
      'Link chưa có tọa độ. Mở đúng ghim trên Google Maps, chọn Chia sẻ rồi sao chép liên kết.'
    )
  const name = title && !pair.test(title) ? title : pair.test(target) ? '' : target
  return { location: coordinatePair(match[1], match[2]), name: name.trim().slice(0, 160), camera }
}

export async function resolveMapLink(link, signal, request = fetch, allowText = false) {
  let target = validate(input(link, 4096))
  const timeout = AbortSignal.timeout(8000)
  for (let n = 0; target.short; n++) {
    if (n >= 4) throw invalid()
    let next
    try {
      const response = await request(target.url.href, {
        redirect: 'manual',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      await response.body?.cancel()
      if ([301, 302, 303, 307, 308].includes(response.status)) next = response.headers.get('location')
    } catch {}
    if (!next)
      throw new HttpError(
        422,
        'Không mở được link rút gọn. Hãy dán đường dẫn đầy đủ trên thanh địa chỉ Google Maps.'
      )
    target = validate(next, target.url)
  }
  return parse(target.url, allowText)
}

export function savedPlace(body) {
  const { latitude, longitude } = body?.location ?? {}
  if (typeof latitude !== 'number' || typeof longitude !== 'number') throw invalid()
  const location = coordinatePair(latitude, longitude)
  const name = input(body.name, 160)
  const address = input(body.address, 350)
  const hash = createHash('sha256')
    .update([latitude.toFixed(6), longitude.toFixed(6), name.toLowerCase()].join('|'))
    .digest('hex')
    .slice(0, 32)
  return { id: 'geo_saved_' + hash, source: 'lovia', name, address, location }
}
