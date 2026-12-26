import { normalize } from '../shared/search.js'
import { input, HttpError } from './places.js'
import { goongPlaces } from './goong.js'
import { workshops } from './workshops.js'
import { statuePainting } from './statue-painting.js'

const fold = (text) =>
  normalize(text)
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\b(?:tp hcm|tphcm|hcm|sai gon|(?:tp|thanh pho) ho chi minh)\b/g, 'ho chi minh')
    .replace(/\bhotels?\b/g, 'khach san')
    .replace(/\b(cafe|coffee)\b/g, 'ca phe')

function parse(raw) {
  const text = input(raw).replace(/\s+/g, ' ')
  const split =
    text.match(/^(.+?)\s+(?:tại|tai|ở|in)\s+(.+)$/i) ||
    text.match(
      /^(.+?)[, ]+\s*(vũng tàu|vung tau|đà lạt|da lat|đà nẵng|da nang|thủ dầu một|thu dau mot|tp\.? ?hcm|hà nội|ha noi)$/i
    )
  const query = (split?.[1] || text).replace(/^(?:tìm kiếm |tìm |các )+/i, '')
  const scenic = /\b(?:view|huong bien|gan bien|ngam bien|sat bien)\b/.test(fold(query))
  const category =
    scenic &&
    fold(query).match(/^(khach san|ks|quan ca phe|ca phe|nha hang|homestay|quan an|quan nuong|quan lau)\b/)
  const term = category ? category[1] : query
  return { term, area: split?.[2], scenic: Boolean(category) }
}

function distance(point, other) {
  return (
    Math.hypot(
      point.latitude - other.latitude,
      (point.longitude - other.longitude) * Math.cos((point.latitude * Math.PI) / 180)
    ) * 111.32
  )
}

async function localSearch(storage, owner, term, region, center) {
  const area = fold(region || '')
    .replace(/ viet nam$/, '')
    .replace(
      /^(?:phuong |thanh pho |tp )?thu dau mot(?: ho chi minh| (?:tinh )?binh duong)?$/,
      'thu dau mot'
    )
    .replace(/^(?:thanh pho |tp )?cao lanh(?: (?:tinh )?dong thap)?$/, 'cao lanh')
  const query = fold(term)
  const words = query.split(' ').filter(Boolean)
  if (!words.length) return []
  const saved = await storage.savedPlaces(owner, words)
  const suggestions = query === 'to tuong' ? statuePainting : storage.managedPlaces ? [] : workshops
  return [...saved, ...suggestions.filter((p) => !saved.some((row) => row.id === p.id))]
    .filter((p) => {
      const content = fold([p.name, p.alias, p.address].join(' '))
      // Thủ Dầu Một also has the HCMC autocomplete label in its aliases.
      if (area === 'ho chi minh' && !fold(p.address).includes(area)) return false
      if (
        area &&
        !content.includes(area) &&
        !fold(p.address).includes(area.split(' ho chi minh')[0].trim() || area)
      )
        return false
      if (center && distance(center, p.location) > 35) return false
      // "Lầu 1, Quận 1" in an address is not a match for "quán lẩu".
      const keywords = fold([p.name, p.alias].join(' '))
      // In "quan ca phe", the word "quan" already contains the substring "an".
      if (query === 'quan an') return /\b(quan an|nha hang)\b/.test(keywords)
      if (query === 'to tuong') return /\bto tuong\b/.test(keywords)
      return (
        words.every((w) => keywords.includes(w)) ||
        (/\d/.test(term) && fold(p.address).includes(fold(term)))
      )
    })
    .sort((a, b) => (center ? distance(center, a.location) - distance(center, b.location) : 0))
    .slice(0, 12)
    .map(({ alias, ...p }) => p)
}

export function discovery(geo, storage, key, request) {
  const goong = goongPlaces(key, request)
  return async function search(data, owner, signal) {
    const { term, area, scenic } = parse(data?.q)
    const explicitArea = area || (data.area === undefined ? undefined : input(data.area, 150))
    const origins = data.origins ?? []
    if (!Array.isArray(origins) || (origins.length !== 0 && origins.length !== 2))
      throw new HttpError(400, 'Cần đủ hai địa chỉ để tìm điểm giữa.')
    const useMiddle =
      !area &&
      !data.areaId &&
      origins.length === 2 &&
      (!explicitArea || fold(explicitArea) === 'ho chi minh')
    const scope = { scenic }
    function midpoint([a, b]) {
      return { latitude: (a.latitude + b.latitude) / 2, longitude: (a.longitude + b.longitude) / 2 }
    }
    const painting = fold(term) === 'to tuong'
    if (useMiddle && (painting || origins.every((o) => o?.location)))
      scope.midpoint = midpoint(await Promise.all(origins.map((o) => geo.originPoint(o, signal))))
    const local = await localSearch(storage, owner, term, useMiddle ? '' : explicitArea, scope.midpoint)
    const notes = []
    if (area) notes.push('Khu vực tìm kiếm theo từ khóa của bạn là ' + area + '.')
    if (scenic) notes.push('Hãy xem ảnh hoặc review để xác nhận tầm nhìn thực tế.')
    async function result(places, bounds, source) {
      return {
        places: await storage.scores(places),
        bounds,
        source: places.length ? source : undefined,
        area: area || undefined,
        notice: notes.join(' ') || undefined,
      }
    }
    if (local.length) return result(local, undefined, 'lovia')
    if (useMiddle) {
      scope.midpoint ??= midpoint(await Promise.all(origins.map((o) => geo.originPoint(o, signal))))
      notes.push('Tìm quanh điểm giữa hai nơi xuất phát theo đường thẳng.')
    }
    let found, failure
    try {
      found = await geo.search(term, explicitArea, area ? undefined : data.areaId, signal, scope)
    } catch (error) {
      if (signal?.aborted || !(error instanceof HttpError) || error.status === 400) throw error
      failure = error
    }
    const matchesActivity = (p) => !painting || /\bto tuong\b/.test(fold(p.name))
    const rows = (found?.places || []).filter(matchesActivity)
    if (!rows.some((p) => !p.alternative) && goong) {
      try {
        const searchText = scope.center ? term : [term, explicitArea].filter(Boolean).join(', ')
        const additional = (await goong(searchText, scope.center, signal)).filter(matchesActivity)
        if (additional.length) return result(additional, scope.bounds, 'goong')
      } catch (error) {
        if (!rows.length) throw error
        notes.push('Goong chưa phản hồi.')
      }
    }
    if (failure) throw failure
    return result(rows, found.bounds, 'geoapify')
  }
}
