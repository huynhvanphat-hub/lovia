export const communityPlace = (place) => place?.id?.startsWith('geo_') === true
export const modes = {
  TWO_WHEELER: { name: 'Xe máy', maps: 'two-wheeler' },
  DRIVE: { name: 'Ô tô', maps: 'driving' },
  WALK: { name: 'Đi bộ', maps: 'walking' },
}
export const travelers = [
  { id: 'a', label: 'Bạn', color: '#1465d8' },
  { id: 'b', label: 'Người ấy', color: '#dc2774' },
]

export const mapsBase = 'https://www.google.com/maps'
export function mapsUrl(query, id, directions = false, origin) {
  const key = directions ? 'destination' : 'query'
  const params = new URLSearchParams({ api: '1', [key]: query })
  if (id && !id.startsWith('geo_')) params.set(key + '_place_id', id)
  if (directions && origin) {
    params.set('origin', origin.text.trim())
    if (origin.placeId && !origin.placeId.startsWith('geo_')) params.set('origin_place_id', origin.placeId)
    params.set('travelmode', modes[origin.mode].maps)
  }
  return mapsBase + (directions ? '/dir/' : '/search/') + '?' + params
}

export function addressOf(place) {
  const name = place.name?.trim()
  const address = place.address?.trim()
  // A pin created by tapping an unnamed point must keep its exact position.
  if (place.pin || (!name && !address))
    return [place.location.latitude.toFixed(6), place.location.longitude.toFixed(6)].join(',')
  if (!name || address === name || address?.startsWith(name + ',')) return address
  return [name, address].filter(Boolean).join(', ')
}
