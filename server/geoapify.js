import { HttpError, input } from './places.js'
import { normalize } from '../shared/search.js'
import { travelers } from '../shared/travel.js'

const modes = { TWO_WHEELER: 'motorcycle', DRIVE: 'drive', WALK: 'walk' }
const categories = {
  hotel: 'accommodation.hotel',
  hotels: 'accommodation.hotel',
  'khach san': 'accommodation.hotel',
  ks: 'accommodation.hotel',
  'nha nghi': 'accommodation.guest_house,accommodation.motel',
  motel: 'accommodation.motel',
  hostel: 'accommodation.hostel',
  'can ho': 'accommodation.apartment',
  'ca phe': 'catering.cafe',
  'tra sua': 'catering.cafe.bubble_tea',
  pizza: 'catering.restaurant.pizza,catering.fast_food.pizza',
  sushi: 'catering.restaurant.sushi',
  'hai san': 'catering.restaurant.seafood',
  'mon nhat': 'catering.restaurant.japanese',
  'mon han': 'catering.restaurant.korean',
  'mon thai': 'catering.restaurant.thai',
  'bo bit tet': 'catering.restaurant.steak_house',
  burger: 'catering.restaurant.burger,catering.fast_food.burger',
  kem: 'catering.ice_cream,catering.cafe.ice_cream',
  spa: 'leisure.spa',
  'so thu': 'entertainment.zoo',
  'cong vien nuoc': 'entertainment.water_park',
  'san vuon': 'catering.cafe',
  'rap chieu phim': 'entertainment.cinema',
  'rap phim': 'entertainment.cinema',
  'xem phim': 'entertainment.cinema',
  'nha hang': 'catering.restaurant',
  restaurant: 'catering.restaurant',
  'quan nhau': 'catering.pub,catering.bar',
  bar: 'catering.bar',
  pub: 'catering.pub',
  cinema: 'entertainment.cinema',
  park: 'leisure.park',
  'quan an': 'catering',
  'an uong': 'catering',
  'an vat': 'catering',
  'cong vien': 'leisure.park',
  'bao tang': 'entertainment.museum',
  'trung tam thuong mai': 'commercial.shopping_mall',
  'khu vui choi': 'entertainment,leisure',
  'vui choi': 'entertainment,leisure',
  'di choi': 'entertainment,leisure,tourism',
  'dia diem hen ho':
    'catering.cafe,catering.restaurant,leisure.park,entertainment.cinema,entertainment.museum',
}
const nearbyCategories =
  'catering,leisure,entertainment,tourism,commercial,accommodation,religion,education,healthcare'

// Only remove generic modifiers. A specific name like "Công viên Tao Đàn" stays a text search.
function searchType(term) {
  const key = normalize(term)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/^(?:tim |cac )+/, '')
    .replace(/^(?:quan )?(?:ca phe|ca fe|cafe|caphe|coffee(?: shop)?|cf)(?= |$)/, 'ca phe')
    .replace(/^quan tra sua\b/, 'tra sua')
    .replace(/(?: (?:dep|ngon|re|gia re|yen tinh|lang man|chill|gan day|san vuon|cho cap doi))+$/, '')
  if (/^(?:home ?stay|nha homestay)$/.test(key))
    return { kind: 'home', fallback: 'accommodation.guest_house,accommodation.apartment' }
  if (/^(?:(?:quan|nha hang|buffet|an) )?(?:lau(?: nuong)?|hot ?pot)(?: buffet)?$/.test(key))
    return { kind: 'hotpot', fallback: 'catering.restaurant' }
  if (
    /^(?:(?:quan|nha hang|buffet|an) )?(?:thit nuong|nuong(?: lau)?|bbq|barbecue|grill)(?: buffet)?$/.test(
      key
    )
  )
    return { kind: 'grill', fallback: 'catering.restaurant' }
  if (Object.hasOwn(categories, key)) {
    const category = categories[key]
    const [root, group] = category.split('.')
    const similar =
      root === 'catering' && ['restaurant', 'cafe'].includes(group) ? 'catering.' + group : root
    return { category, fallback: category !== similar ? similar : null }
  }
  return {}
}
const minResults = 5
const expandedRadius = 35000
function metersFrom([lon, lat], [x, y]) {
  return 111320 * Math.hypot((lon - x) * Math.cos((lat * Math.PI) / 180), lat - y)
}

const regionTypes = new Set([
  'city',
  'state',
  'county',
  'district',
  'suburb',
  'locality',
  'neighbourhood',
  'municipality',
  'postcode',
  'quarter',
  'village',
])
const xy = (feature) => feature.geometry.coordinates
const point = ([longitude, latitude]) => ({ latitude, longitude })
function coordinates(loc) {
  const { latitude: lat, longitude: lon } = loc ?? {}
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180)
    throw new HttpError(400, 'Tọa độ địa điểm không hợp lệ.')
  return [lon, lat]
}
const hcmDistricts = ['Bình Thạnh', 'Bình Tân', 'Gò Vấp', 'Phú Nhuận', 'Tân Bình', 'Tân Phú']
// Qualify names that Geoapify otherwise matches to smaller localities in other provinces.
const provinceQueries = new Map([
  ['binh duong', 'Tỉnh Bình Dương'],
  ['thanh hoa', 'Tỉnh Thanh Hóa'],
  ['bac ninh', 'Tỉnh Bắc Ninh, Việt Nam'],
  ['phu tho', 'Tỉnh Phú Thọ'],
  ['ninh binh', 'Tỉnh Ninh Bình'],
])
function regionText(raw) {
  const name = normalize(raw).replace(/\s+/g, ' ')
  const province = provinceQueries.get(name.replace(/^tinh /, ''))
  if (province) return province
  if (/^(?:tp\.?\s*|thanh pho )thu duc\b/.test(name)) return 'Thành phố Thủ Đức'
  const local = name
    .replace(/^(?:quan |q\. ?)/, '')
    .replace(/[, ]+(?:tp\.?\s*|thanh pho )?(?:hcm|ho chi minh|sai gon)$/, '')
  const named = hcmDistricts.find((d) => normalize(d) === local)
  if (named) return 'Quận ' + named
  if (/^(?:tp\.? |thanh pho )?thu dau mot\b/.test(name)) return 'Thủ Dầu Một, Bình Dương'
  if (/^(?:tp\.?\s*|thanh pho )?(?:hcm|ho chi minh|sai gon)$/.test(name)) return 'TP. Hồ Chí Minh'
  const district = name.match(/^(?:quan|q\.?|district)\s*(\d+)\b/)
  if (district && (/ho chi minh|hcm|sai gon/.test(name) || /^(?:quan|q\.?|district)\s*\d+$/.test(name)))
    return 'Quận ' + district[1] + ', TP. Hồ Chí Minh'
  return raw
}
function bounds(feature) {
  const [lng, lat] = xy(feature)
  const box = feature.bbox
  // Some city boundaries include offshore islands. Bias broad searches toward the urban centre.
  const valid =
    box?.length === 4 &&
    box[2] > box[0] &&
    box[3] > box[1] &&
    box[2] - box[0] < 0.8 &&
    box[3] - box[1] < 0.8
  return valid ? box : [lng - 0.1, lat - 0.1, lng + 0.1, lat + 0.1]
}
function inBox([lng, lat], [west, south, east, north]) {
  return lng >= west && lng <= east && lat >= south && lat <= north
}
// Geoapify sometimes returns numeric business names (e.g. 494 in Cao Lãnh).
function placeText(value) {
  if (Number.isFinite(value)) return String(value)
  return typeof value === 'string' ? value.trim() : ''
}
function validPlace(f) {
  const coords = f?.geometry?.coordinates
  return (
    f?.properties?.place_id &&
    Array.isArray(coords) &&
    coords.length >= 2 &&
    coords.every(Number.isFinite) &&
    Math.abs(coords[0]) <= 180 &&
    Math.abs(coords[1]) <= 90
  )
}
function asPlace(f) {
  const p = f.properties,
    raw = p.datasource?.raw
  const id = raw?.osm_id && raw.osm_type ? 'geo_' + raw.osm_type + '_' + raw.osm_id : 'geo_' + p.place_id
  const name = placeText(p.name) || placeText(p.address_line1)
  const address = placeText(p.address_line2) || placeText(p.formatted)
  return { id, name, location: point(xy(f)), address, source: 'geoapify' }
}
export function geoId(value) {
  if (typeof value !== 'string' || !/^geo_[a-zA-Z0-9_-]{1,512}$/.test(value))
    throw new HttpError(400, 'Mã địa điểm không hợp lệ.')
  return value
}

export function geoapify(key, request = fetch) {
  async function get(endpoint, params, signal) {
    const url = new URL('https://api.geoapify.com/' + endpoint)
    url.search = new URLSearchParams({ ...params, apiKey: key })
    try {
      const timeout = AbortSignal.timeout(13000)
      const res = await request(url.href, {
        redirect: 'error',
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      })
      if (res.status === 429) throw new HttpError(429, 'Đã đạt giới hạn Geoapify. Hãy thử lại sau.')
      if (res.status === 401 || res.status === 403)
        throw new HttpError(503, 'Hãy kiểm tra cấu hình khóa Geoapify.')
      if (res.status === 400 && params.filter?.startsWith('place:')) return []
      if (!res.ok) throw new Error()
      return (await res.json()).features ?? []
    } catch (e) {
      // Do not log the error or the upstream URL, which contains an address and server key.
      if (e instanceof HttpError) throw e
      throw new HttpError(502, 'Không kết nối được Geoapify. Hãy thử lại.')
    }
  }
  async function locate(text, signal, area = false, autocomplete = false) {
    const term = area ? regionText(text) : text
    const rows = await get(
      'v1/geocode/' + (autocomplete && !area ? 'autocomplete' : 'search'),
      {
        text: term,
        filter: 'countrycode:vn',
        lang: 'vi',
        limit: 6,
      },
      signal
    )
    if (!area) return rows
    const first = normalize(term).split(',')[0]
    const district = first.match(/^quan (\d+)\b/)
    return rows.filter((f) => {
      const p = f.properties,
        label = normalize(p.formatted || '')
      if (district) return label.split(',')[0] === 'quan ' + district[1]
      // Former administrative boundaries can be indexed as amenities, alongside schools and hospitals.
      if (p.result_type === 'amenity')
        return /^(quan|huyen|phuong|thanh pho|tinh|thi xa|xa) /.test(first) && label.split(',')[0] === first
      if (!regionTypes.has(p.result_type)) return false
      return !term.startsWith('Thủ Dầu Một') || label.includes('thu dau mot')
    })
  }
  async function suggest(body, signal) {
    if (!['area', 'origin'].includes(body?.kind)) throw new HttpError(400, 'Loại gợi ý không hợp lệ.')
    const area = body.kind === 'area'
    const rows = await locate(input(body.input, 200), signal, area, true)
    const unique = new Map()
    for (const f of rows) {
      const text = f.properties.formatted
      if (!text || unique.has(text)) continue
      const id = area
        ? 'box:' + bounds(f).join(',') + (f.properties.place_id ? ':' + f.properties.place_id : '')
        : 'geo_' + f.properties.place_id
      unique.set(text, {
        id,
        text,
        location: point(xy(f)),
        ...(!area && regionTypes.has(f.properties.result_type) ? { areaOrigin: true } : {}),
      })
    }
    return [...unique.values()].slice(0, 5)
  }
  async function originPoint(origin, signal) {
    if (origin?.location) return point(coordinates(origin.location))
    const [feature] = await locate(input(origin?.address, 200), signal)
    if (!feature) throw new HttpError(422, 'Không xác định được điểm xuất phát. Chọn một gợi ý địa chỉ.')
    return point(xy(feature))
  }
  async function lookupMapText(text, signal) {
    const query = text.replace(/^[23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,4}\s+/i, '')
    const name = query.split(',')[0].trim()
    const rows = await locate(query, signal)
    const hit = rows.find((f) => normalize(f.properties.formatted || '').includes(normalize(name)))
    if (!hit) return null
    return {
      name: placeText(hit.properties.name) || name,
      address: hit.properties.formatted,
      location: point(xy(hit)),
      estimated: true,
    }
  }
  async function reverse(location, signal) {
    const [lon, lat] = coordinates(location)
    const [f] = await get('v1/geocode/reverse', { lon, lat, lang: 'vi', limit: 1 }, signal)
    if (!f) return {}
    return {
      name: f.properties.result_type === 'amenity' ? placeText(f.properties.name) : undefined,
      address: f.properties.formatted,
    }
  }
  async function search(q, area, areaId, signal, scope = {}) {
    const term = input(q)
    const region = area === undefined ? 'TP. Hồ Chí Minh' : input(area, 150)
    let box, regionId
    if (scope.midpoint) {
      const [lng, lat] = coordinates(scope.midpoint)
      box = [lng - 0.05, lat - 0.05, lng + 0.05, lat + 0.05]
    } else if (areaId !== undefined) {
      if (typeof areaId !== 'string' || !/^box:[0-9.,-]{7,120}(?::[a-zA-Z0-9_-]{1,512})?$/.test(areaId))
        throw new HttpError(400, 'Khu vực không hợp lệ.')
      const parts = areaId.split(':')
      box = parts[1].split(',').map(Number)
      regionId = parts[2]
      const [w, s, e, n] = box
      if (box.length !== 4 || !(w < e && s < n && w >= 100 && e <= 112 && s >= 7 && n <= 25))
        throw new HttpError(400, 'Khu vực không hợp lệ.')
    } else {
      const [feature] = await locate(region, signal, true)
      if (!feature)
        throw new HttpError(422, 'Chưa xác định được khu vực. Hãy nhập thêm tên thành phố hoặc chọn gợi ý.')
      box = bounds(feature)
      regionId = feature.properties.place_id
    }
    const workshop = /^(?:workshop|lop hoc)\b/.test(normalize(term))
    const { category, kind, fallback } = searchType(term)
    const [w, s, e, n] = box
    const center = [(w + e) / 2, (s + n) / 2]
    scope.center = { latitude: center[1], longitude: center[0] }
    scope.bounds = box
    const rect = 'rect:' + box.join(',')
    const circle = 'circle:' + [...center, expandedRadius].join(',')
    const params = { lang: 'vi', bias: 'proximity:' + center.join(',') }
    const nameWords = normalize(term)
      .replace(
        /\b(?:quan ca phe|ca phe|cafe|coffee shop|coffee|quan|cong vien|nha hang|rap phim|rap chieu phim|bao tang)\b/g,
        ''
      )
      .split(/[^a-z0-9]+/)
      .filter(Boolean)
    const venues = new Map()
    const seen = new Set()
    let inferredCategory
    function collect(rows, filter, alternative = false) {
      for (const f of rows) {
        if (!validPlace(f)) continue
        const p = f.properties
        if (
          (!placeText(p.name) && (kind || category || alternative)) ||
          (p.country_code && p.country_code !== 'vn')
        )
          continue
        const coords = xy(f)
        const inside = inBox(coords, box)
        const distance = metersFrom(center, coords)
        if ((filter === rect && !inside) || (filter === circle && distance > expandedRadius)) continue
        const venue = asPlace(f)
        if (!venue.name || venues.has(venue.id)) continue
        const name = normalize(venue.name)
        if (
          category === 'accommodation.hotel' &&
          /\bkaraoke\b/.test(name) &&
          !/\b(?:hotel|khach san)\b/.test(name)
        )
          continue
        if (!alternative && !category) {
          if (kind === 'home' && !/home[ -]?stay/.test(name)) continue
          if (kind === 'hotpot' && !/\b(lau|hot[ -]?pot|haidilao|kichi)\b/.test(name)) continue
          if (
            kind === 'grill' &&
            !p.categories?.includes('catering.restaurant.barbecue') &&
            (!/\b(nuong|bbq|barbecue|grill|yakiniku|gogi)\b/.test(name) ||
              /bun thit nuong|banh trang nuong|nem nuong|banh mi|com tam/.test(name))
          )
            continue
          if (workshop) {
            if (
              !/workshop|pottery|handmade|ceramics?|thu cong|lam gom|tufting/.test(name) ||
              /\b(auto|bikes?|repair|mechanic|coffee|ca phe|nha xuong|garage|car|motor)\b/.test(name)
            )
              continue
          } else if (!kind) {
            const text = normalize(venue.name + ' ' + (venue.address || '')).replace(/[^a-z0-9]/g, '')
            if (!nameWords.every((word) => text.includes(word))) continue
          }
        }
        const fingerprint = name.replace(/[^a-z0-9]/g, '') + ':' + coords.map((v) => v.toFixed(3)).join(',')
        if (seen.has(fingerprint)) continue
        seen.add(fingerprint)
        if (!inside && filter === circle) venue.expandedKm = Math.round(distance / 100) / 10
        if (alternative) venue.alternative = true
        if (!kind && !category && !alternative)
          inferredCategory ??= [p.category, ...(p.categories ?? [])].find((c) =>
            /^(catering|accommodation|leisure|entertainment|tourism)(?:\.[a-z_]+){1,2}$/.test(c)
          )
        venues.set(venue.id, { venue, distance })
      }
    }
    // Keep valid results if one supplemental data source is unavailable.
    async function batch(queries, alternative = false) {
      const responses = await Promise.allSettled(
        queries.map(([path, options]) => get(path, { ...params, ...options }, signal))
      )
      if (signal?.aborted) throw signal.reason
      if (!venues.size && responses.every((r) => r.status === 'rejected')) throw responses[0].reason
      responses.forEach((r, i) => {
        if (r.status === 'fulfilled') collect(r.value, queries[i][1].filter, alternative)
      })
    }
    const poi = (categories, filter, name) => [
      'v2/places',
      { categories, filter, limit: 40, ...(name ? { name } : {}) },
    ]
    const byName = (text, filter) => ['v1/geocode/search', { text, filter, limit: 24 }]
    if (workshop) {
      await batch([
        byName('Workshop', circle),
        poi(nearbyCategories, circle, 'handmade'),
        poi(nearbyCategories, circle, 'workshop'),
      ])
    } else if (kind) {
      // There is no dedicated hotpot or homestay category. Search by name as well as cuisine.
      const queries = {
        home: [
          byName('homestay', circle),
          poi('accommodation', circle, 'homestay'),
          poi('accommodation', circle, 'home stay'),
        ],
        hotpot: [poi('catering', circle, 'Lẩu'), poi('catering', circle, 'hotpot')],
        grill: [
          poi('catering', circle, 'Nướng'),
          poi('catering', circle, 'BBQ'),
          poi('catering.restaurant.barbecue', circle),
        ],
      }
      await batch(queries[kind])
    } else if (category) {
      await batch([poi(category, regionId ? 'place:' + regionId : rect)])
      if (!venues.size && regionId) await batch([poi(category, rect)])
      if (venues.size < minResults) await batch([poi(category, circle)])
    } else {
      await batch([byName(term, rect)])
      if (venues.size < minResults)
        await batch([
          byName(term, circle),
          poi(nearbyCategories, circle, term),
          ['v1/geocode/autocomplete', { filter: rect, text: term, limit: 12 }],
        ])
    }
    const similar = fallback || inferredCategory
    if (venues.size < minResults && similar) await batch([poi(similar, circle)], true)
    const ranked = [...venues.values()].sort(
      (a, b) =>
        Number(!!a.venue.alternative) - Number(!!b.venue.alternative) ||
        Number(a.venue.expandedKm != null) - Number(b.venue.expandedKm != null) ||
        (scope.scenic
          ? Number(/sea|beach|ocean|bien|view/.test(normalize(b.venue.name))) -
            Number(/sea|beach|ocean|bien|view/.test(normalize(a.venue.name)))
          : 0) ||
        a.distance - b.distance
    )
    const places = []
    for (const { venue } of ranked) {
      if (places.length >= minResults && (venue.alternative || venue.expandedKm != null)) break
      places.push(venue)
      if (places.length === 12) break
    }
    return { places, bounds: box }
  }

  async function nearby(body, signal) {
    const [lon, lat] = coordinates(body)
    const { radius } = body
    if (!Number.isInteger(radius) || radius < 15 || radius > 120)
      throw new HttpError(400, 'Bán kính tìm kiếm không hợp lệ.')
    const rows = await get(
      'v2/places',
      {
        categories: nearbyCategories,
        filter: 'circle:' + [lon, lat, radius].join(','),
        bias: 'proximity:' + [lon, lat].join(','),
        lang: 'vi',
        limit: 12,
      },
      signal
    )
    const closest = rows
      .filter(validPlace)
      .filter(
        ({ properties: p }) => placeText(p.name) && Number.isFinite(p.distance) && p.distance <= radius
      )
      .sort((a, b) => a.properties.distance - b.properties.distance)[0]
    if (closest) return { ...asPlace(closest), distance: Math.round(closest.properties.distance) }

    const [address] = await get('v1/geocode/reverse', { lat, lon, lang: 'vi', limit: 1 }, signal)
    return {
      id: 'geo_pin_' + Math.round(lat * 1e6) + '_' + Math.round(lon * 1e6),
      source: 'geoapify',
      location: point([lon, lat]),
      pin: true,
      name: 'Vị trí đã ghim',
      address: address?.properties.formatted || [lat.toFixed(6), lon.toFixed(6)].join(', '),
    }
  }
  async function routes(body, signal) {
    geoId(body?.destinationId)
    const destination = coordinates(body.destination)
    const seen = new Set()
    if (!Array.isArray(body.origins) || body.origins.length < 1 || body.origins.length > 2)
      throw new HttpError(400, 'Cần một hoặc hai điểm xuất phát.')
    const jobs = body.origins.map((item) => {
      if (
        !travelers.some((t) => t.id === item?.id) ||
        seen.has(item.id) ||
        typeof item.mode !== 'string' ||
        !Object.hasOwn(modes, item.mode)
      )
        throw new HttpError(400, 'Người đi hoặc phương tiện không hợp lệ.')
      seen.add(item.id)
      return {
        id: item.id,
        mode: modes[item.mode],
        start: item.location ? coordinates(item.location) : input(item.address, 200),
      }
    })
    return Promise.all(
      jobs.map(async ({ id, mode, start }) => {
        try {
          let areaOrigin = false
          if (typeof start === 'string') {
            const [origin] = await locate(start, signal)
            if (!origin) return { id, error: 'Không tìm thấy địa chỉ. Hãy chọn một gợi ý.' }
            start = xy(origin)
            areaOrigin = regionTypes.has(origin.properties.result_type)
          }
          const latLng = ([lng, lat]) => [lat, lng]
          const originInfo = { originLocation: point(start), areaOrigin }
          if (start[0] === destination[0] && start[1] === destination[1])
            return { id, ...originInfo, distanceMeters: 0, durationSeconds: 0, path: [latLng(start)] }
          // Geoapify defaults to uncongested roads. Its traffic model is an estimate, not live traffic.
          const traffic = mode === 'walk' ? undefined : 'approximated'
          const [route] = await get(
            'v1/routing',
            {
              mode,
              waypoints: [latLng(start), latLng(destination)].join('|'),
              ...(traffic && { traffic }),
            },
            signal
          )
          if (!route) return { id, error: 'Không tìm thấy tuyến. Hãy thử phương tiện khác.' }
          const { distance, time } = route.properties
          const line =
            route.geometry.type === 'MultiLineString'
              ? route.geometry.coordinates.flat()
              : route.geometry.coordinates
          if (
            !line.length ||
            !Number.isFinite(distance) ||
            distance < 0 ||
            !Number.isFinite(time) ||
            time < 0
          )
            throw new Error()
          return {
            id,
            ...originInfo,
            traffic,
            distanceMeters: Math.round(distance),
            durationSeconds: Math.round(time),
            path: line.map(latLng),
          }
        } catch (e) {
          return {
            id,
            error: e instanceof HttpError ? e.message : 'Chưa tính được tuyến này. Hãy thử lại.',
          }
        }
      })
    )
  }
  // Fallback only. Never pass arbitrary paths, query parameters or upstream errors through.
  async function mapTile({ z, x, y }) {
    if (![z, x, y].every((v) => /^(0|[1-9]\d{0,5})$/.test(v)) || +z > 19 || +x >= 2 ** z || +y >= 2 ** z)
      throw new HttpError(400, 'Tọa độ bản đồ không hợp lệ.')
    const url = new URL(`https://maps.geoapify.com/v1/tile/osm-bright/${z}/${x}/${y}.png`)
    url.searchParams.set('apiKey', key)
    try {
      const res = await request(url.href, { redirect: 'error', signal: AbortSignal.timeout(8000) })
      if (res.ok && res.headers.get('content-type')?.startsWith('image/png'))
        return Buffer.from(await res.arrayBuffer())
    } catch {
      // The fetch error may contain the server-only key.
    }
    throw new HttpError(502, 'Chưa tải được nền bản đồ.')
  }
  return { suggest, search, nearby, routes, originPoint, reverse, lookupMapText, mapTile }
}
