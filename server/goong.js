import { createHash, randomUUID } from 'node:crypto'
import { HttpError } from './places.js'

export function goongPlaces(key, request = fetch) {
  if (!key?.trim()) return null
  return async function search(term, center, signal) {
    const sessiontoken = randomUUID()
    const timeout = AbortSignal.timeout(9500)
    async function get(endpoint, params) {
      const url = new URL('https://rsapi.goong.io/Place/' + endpoint)
      url.search = new URLSearchParams({ ...params, sessiontoken, api_key: key.trim() })
      try {
        const r = await request(url.href, {
          redirect: 'error',
          signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
        })
        if (!r.ok) throw new Error()
        const data = await r.json()
        if (data.status && !['OK', 'ZERO_RESULTS'].includes(data.status)) throw new Error()
        return data
      } catch {
        throw new HttpError(502, 'Goong chưa phản hồi. Hãy thử lại hoặc dán link Google Maps.')
      }
    }
    const options = center ? { location: [center.latitude, center.longitude].join(','), radius: 35 } : {}
    const { predictions = [] } = await get('AutoComplete', { input: term, limit: 8, ...options })
    const ids = [
      ...new Map(predictions.filter((p) => p.place_id).map((p) => [p.place_id, p])).values(),
    ].slice(0, 6)
    const rows = []
    for (let i = 0; i < ids.length && rows.length < 5; i += 3) {
      const batch = await Promise.allSettled(
        ids.slice(i, i + 3).map(async (p) => {
          const { result } = await get('Detail', { place_id: p.place_id })
          const { lat: latitude, lng: longitude } = result?.geometry?.location ?? {}
          const name = result?.name || p.structured_formatting?.main_text
          if (
            !name ||
            !Number.isFinite(latitude) ||
            !Number.isFinite(longitude) ||
            Math.abs(latitude) > 90 ||
            Math.abs(longitude) > 180
          )
            return
          if (
            center &&
            111.32 *
              Math.hypot(
                latitude - center.latitude,
                (longitude - center.longitude) * Math.cos((latitude * Math.PI) / 180)
              ) >
              35
          )
            return
          const id = 'geo_goong_' + createHash('sha256').update(p.place_id).digest('hex').slice(0, 32)
          return {
            id,
            name,
            address: result.formatted_address || p.description,
            location: { latitude, longitude },
            source: 'goong',
          }
        })
      )
      for (const row of batch) if (row.status === 'fulfilled' && row.value) rows.push(row.value)
      if (signal?.aborted) throw signal.reason
    }
    return rows
  }
}
