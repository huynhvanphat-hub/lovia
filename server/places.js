export class HttpError extends Error {
  constructor(status, message) {
    super(message)
    this.status = status
  }
}

export function input(value, max = 100) {
  if (typeof value !== 'string' || !value.trim() || value.length > max) {
    throw new HttpError(400, 'Vui lòng nhập từ 1 đến ' + max + ' ký tự.')
  }
  return value.trim()
}

export function placeId(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9_-]{1,255}$/.test(value))
    throw new HttpError(400, 'Mã địa điểm không hợp lệ.')
  return value
}

// Return only fields needed by the UI. Never persist search results or reviews.
const fields = [
  'id',
  'displayName',
  'formattedAddress',
  'location',
  'rating',
  'userRatingCount',
  'googleMapsUri',
  'attributions',
]
function summary(place) {
  return {
    id: place.id,
    name: place.displayName?.text,
    address: place.formattedAddress,
    location: place.location,
    rating: place.rating,
    count: place.userRatingCount ?? 0,
    url: place.googleMapsUri,
    providers: place.attributions ?? [],
  }
}

export function googlePlaces(key, request = fetch) {
  async function call(path, mask, body, signal) {
    if (!key) throw new HttpError(503, 'Chưa cấu hình khóa Google Places trên máy chủ.')
    try {
      const response = await request('https://places.googleapis.com/v1/places' + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'X-Goog-Api-Key': key, 'X-Goog-FieldMask': mask, 'Content-Type': 'application/json' },
        body: body && JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(9000)]) : AbortSignal.timeout(9000),
      })
      if (response.status === 404) throw new HttpError(404, 'Địa điểm không còn khả dụng.')
      if (response.status === 429)
        throw new HttpError(429, 'Đã hết hạn mức Google Places. Vui lòng thử lại sau.')
      if (!response.ok) throw new Error()
      return await response.json()
    } catch (error) {
      if (error instanceof HttpError) throw error
      throw new HttpError(502, 'Chưa thể kết nối Google Places. Bạn có thể mở trực tiếp Google Maps.')
    }
  }
  const language = { languageCode: 'vi', regionCode: 'VN' }
  async function region(area, id, signal) {
    // The user can submit a typed area directly, or pick a precise prediction.
    const viewport = id
      ? (await call('/' + placeId(id) + '?languageCode=vi', 'viewport', undefined, signal)).viewport
      : (
          await call(
            ':searchText',
            'places.viewport',
            { textQuery: area, ...language, pageSize: 1 },
            signal
          )
        ).places?.[0]?.viewport
    if (!viewport?.low || !viewport?.high)
      throw new HttpError(
        422,
        'Chưa xác định được khu vực. Hãy thêm tên tỉnh, thành phố hoặc chọn một gợi ý.'
      )
    return { rectangle: viewport }
  }
  return {
    async suggest(body, signal) {
      if (!['area', 'origin'].includes(body?.kind)) throw new HttpError(400, 'Loại gợi ý không hợp lệ.')
      const result = await call(
        ':autocomplete',
        'suggestions.placePrediction.placeId,suggestions.placePrediction.text.text',
        {
          input: input(body.input, 200),
          ...language,
          includedRegionCodes: ['vn'],
          ...(body.kind === 'area' ? { includedPrimaryTypes: ['(regions)'] } : {}),
        },
        signal
      )
      return (result.suggestions ?? []).flatMap(({ placePrediction: p }) =>
        p?.placeId && p.text?.text ? [{ id: p.placeId, text: p.text.text }] : []
      )
    },
    async search(query, area, areaId, signal) {
      const term = input(query)
      const name = area === undefined ? '' : input(area, 150)
      if (areaId !== undefined && !name) throw new HttpError(400, 'Thiếu tên khu vực.')
      const locationRestriction = name ? await region(name, areaId, signal) : undefined
      const result = await call(
        ':searchText',
        fields.map((k) => 'places.' + k).join(','),
        {
          textQuery: name ? term + ', ' + name : term,
          locationRestriction,
          ...language,
          pageSize: 12,
        },
        signal
      )
      return (result.places ?? []).map(summary)
    },
    async details(id, signal) {
      const place = await call(
        '/' + placeId(id) + '?languageCode=vi',
        [...fields, 'reviews'].join(','),
        undefined,
        signal
      )
      return {
        ...summary(place),
        reviews: (place.reviews ?? []).map((r) => ({
          rating: r.rating,
          text: r.text?.text ?? r.originalText?.text,
          time: r.relativePublishTimeDescription,
          author: r.authorAttribution?.displayName,
          profile: r.authorAttribution?.uri,
          photo: r.authorAttribution?.photoUri,
          url: r.googleMapsUri,
          flag: r.flagContentUri,
        })),
      }
    },
  }
}
