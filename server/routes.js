import { modes, travelers } from '../shared/travel.js'
import { HttpError, input, placeId } from './places.js'

function validate(body) {
  const destination = { placeId: placeId(body?.destinationId) }
  if (!Array.isArray(body.origins) || body.origins.length < 1 || body.origins.length > 2)
    throw new HttpError(400, 'Cần một hoặc hai điểm xuất phát.')
  const seen = new Set()
  return body.origins.map((item) => {
    if (!travelers.some((t) => t.id === item?.id) || seen.has(item.id))
      throw new HttpError(400, 'Người đi không hợp lệ.')
    seen.add(item.id)
    if (typeof item.mode !== 'string' || !Object.hasOwn(modes, item.mode))
      throw new HttpError(400, 'Phương tiện không hợp lệ.')
    const origin =
      item.placeId !== undefined
        ? { placeId: placeId(item.placeId) }
        : { address: input(item.address, 200) }
    return {
      id: item.id,
      params: {
        origin,
        destination,
        travelMode: item.mode,
        languageCode: 'vi',
        regionCode: 'vn',
        units: 'METRIC',
      },
    }
  })
}

export function googleRoutes(key, request = fetch) {
  async function compute({ id, params }, signal) {
    try {
      const response = await request('https://routes.googleapis.com/directions/v2:computeRoutes', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Goog-Api-Key': key,
          'X-Goog-FieldMask': 'routes.duration,routes.distanceMeters,routes.polyline.encodedPolyline',
        },
        body: JSON.stringify(params),
        signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
      })
      if (response.status === 429) return { id, error: 'Đã hết hạn mức chỉ đường. Vui lòng thử lại sau.' }
      if ([400, 404].includes(response.status))
        return { id, error: 'Kiểm tra địa chỉ hoặc chọn một gợi ý cụ thể hơn.' }
      if (!response.ok) throw new Error()
      const route = (await response.json()).routes?.[0]
      if (!route) return { id, error: 'Chưa tìm thấy đường đi. Hãy thử phương tiện hoặc địa chỉ khác.' }
      const distanceMeters = route.distanceMeters
      const duration = route.duration?.match(/^(\d+(?:\.\d+)?)s$/)
      const encodedPolyline = route.polyline?.encodedPolyline
      if (
        !Number.isFinite(distanceMeters) ||
        distanceMeters < 0 ||
        !duration ||
        (!encodedPolyline && distanceMeters > 0)
      )
        throw new Error()
      return {
        id,
        distanceMeters,
        durationSeconds: Math.round(Number(duration[1])),
        encodedPolyline: encodedPolyline || '',
      }
    } catch {
      return { id, error: 'Chưa thể tính đường đi. Vui lòng thử lại hoặc mở Google Maps.' }
    }
  }
  return async function routes(body, signal = new AbortController().signal) {
    if (!key) throw new HttpError(503, 'Chưa cấu hình Google Routes trên máy chủ.')
    // Validate the entire batch before the first billable request. Each route may fail independently.
    const trips = validate(body)
    return Promise.all(trips.map((trip) => compute(trip, signal)))
  }
}
