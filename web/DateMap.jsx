import React, { useEffect, useRef, useState } from 'react'
import { ArrowUpRight, LocateFixed, Route } from 'lucide-react'
import { modes } from '../shared/travel'

const OpenDateMap = React.lazy(() => import('./OpenDateMap'))
const mapsBase = 'https://www.google.com/maps'
export function mapsUrl(query, id, directions = false, origin) {
  const key = directions ? 'destination' : 'query'
  const params = new URLSearchParams({ api: '1', [key]: query })
  if (id && !id.startsWith('geo_')) params.set(key + '_place_id', id)
  if (directions && origin) {
    const start = origin.route?.originLocation ?? origin.location
    params.set(
      'origin',
      id?.startsWith('geo_') && start ? [start.latitude, start.longitude].join(',') : origin.text.trim()
    )
    if (origin.placeId && !origin.placeId.startsWith('geo_')) params.set('origin_place_id', origin.placeId)
    params.set('travelmode', modes[origin.mode].maps)
  }
  return mapsBase + (directions ? '/dir/' : '/search/') + '?' + params
}
export const addressOf = (place) =>
  place.pin || place.source === 'lovia' || place.source === 'goong'
    ? [place.location.latitude.toFixed(6), place.location.longitude.toFixed(6)].join(',')
    : [place.name, place.address].filter(Boolean).join(', ')

let mapsLoad
function loadMaps(key) {
  if (window.google?.maps?.importLibrary) return Promise.resolve(window.google.maps)
  if (!mapsLoad)
    mapsLoad = new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Google Maps timeout')), 12000)
      const script = document.createElement('script')
      window.initLoviaMap = () => {
        clearTimeout(timer)
        resolve(window.google.maps)
      }
      window.gm_authFailure = () => {
        clearTimeout(timer)
        reject()
        window.dispatchEvent(new Event('loviaMapError'))
      }
      script.src =
        'https://maps.googleapis.com/maps/api/js?' +
        new URLSearchParams({
          key,
          callback: 'initLoviaMap',
          language: 'vi',
          loading: 'async',
          v: 'weekly',
        })
      script.onerror = () => {
        clearTimeout(timer)
        reject()
      }
      document.head.append(script)
    })
  return mapsLoad
}

function point(place) {
  return { lat: place.location.latitude, lng: place.location.longitude }
}
function pin(api, position, label, color, title, selected = false) {
  const icon = new api.PinElement({
    glyphText: label,
    background: color,
    borderColor: '#fff',
    glyphColor: '#fff',
    scale: selected ? 1.28 : 1,
  })
  const marker = new api.AdvancedMarkerElement({
    position,
    map: api.map,
    title,
    zIndex: selected ? 100 : 1,
  })
  marker.append(icon)
  return marker
}

function focus(map, position, zoom = 16) {
  map.panTo(position)
  map.setZoom(zoom)
}

function showBounds(map, bounds, position) {
  if (bounds.isEmpty()) return
  if (bounds.getNorthEast().equals(bounds.getSouthWest())) focus(map, position || bounds.getCenter(), 15)
  else map.fitBounds(bounds, { top: 72, bottom: 42, left: 44, right: 44 })
}

function Interactive({ config, places, selected, trips, open, onFail }) {
  const node = useRef()
  const [api, setApi] = useState(null)
  const callback = useRef(open)
  const overview = useRef()
  callback.current = open
  useEffect(() => {
    let stopped = false
    const failed = () => {
      if (!stopped) onFail(true)
    }
    window.addEventListener('loviaMapError', failed)
    async function setup() {
      const maps = await loadMaps(config.mapsKey)
      const [{ Map, Polyline }, { AdvancedMarkerElement, PinElement }, { encoding }] = await Promise.all([
        maps.importLibrary('maps'),
        maps.importLibrary('marker'),
        maps.importLibrary('geometry'),
      ])
      if (stopped) return
      const map = new Map(node.current, {
        mapId: config.mapId,
        center: { lat: 10.77, lng: 106.69 },
        zoom: 13,
        streetViewControl: false,
        mapTypeControl: false,
        fullscreenControl: false,
        clickableIcons: false,
      })
      setApi({ map, Polyline, AdvancedMarkerElement, PinElement, encoding, Bounds: maps.LatLngBounds })
    }
    setup().catch(failed)
    return () => {
      stopped = true
      window.removeEventListener('loviaMapError', failed)
    }
  }, [config.mapsKey, config.mapId, onFail])

  // The same map instance stays mounted when switching between pins or sorting results.
  useEffect(() => {
    if (!api) return
    const bounds = new api.Bounds()
    const markers = []
    places.forEach((place, i) => {
      if (!place.location) return
      const position = point(place)
      const active = selected?.id === place.id
      const marker = pin(api, position, String(i + 1), active ? '#45119d' : '#8652e9', place.name, active)
      marker.gmpClickable = true
      marker.addEventListener('gmp-click', () => callback.current(place))
      markers.push(marker)
      bounds.extend(position)
    })
    if (!selected) showBounds(api.map, bounds)
    return () => markers.forEach((marker) => (marker.map = null))
  }, [api, places, selected?.id])

  useEffect(() => {
    if (!api || !selected?.location) return
    const dest = point(selected)
    const bounds = new api.Bounds()
    bounds.extend(dest)
    const objects = []
    const paths = trips.filter((t) => t.route?.encodedPolyline)
    const starts = []
    for (const trip of paths) {
      const path = api.encoding.decodePath(trip.route.encodedPolyline)
      if (!path.length) continue
      path.forEach((p) => bounds.extend(p))
      // A wide blue stroke and narrower pink stroke keep shared road segments visible.
      const weight = paths.length === 2 && trip.id === 'a' ? 10 : 5
      const zIndex = trip.id === 'a' ? 2 : 3
      for (const opts of [
        { strokeColor: '#fff', strokeWeight: weight + 3, zIndex: 1 },
        { strokeColor: trip.color, strokeWeight: weight, zIndex },
      ])
        objects.push(
          new api.Polyline({ map: api.map, path, clickable: false, strokeOpacity: 0.96, ...opts })
        )
      const marker = pin(api, path[0], trip.id.toUpperCase(), trip.color, trip.label, true)
      marker.zIndex = 80
      if (starts[0]?.point.equals?.(path[0])) {
        starts[0].marker.anchorLeft = '-92%'
        marker.anchorLeft = '-8%'
      }
      starts.push({ marker, point: path[0] })
      objects.push(marker)
    }
    overview.current = bounds
    if (objects.length) showBounds(api.map, bounds, dest)
    else focus(api.map, dest)
    return () => {
      for (const obj of objects) {
        if (obj.setMap) obj.setMap(null)
        else obj.map = null
      }
    }
  }, [api, selected, trips])
  return (
    <>
      <div ref={node} className="map" aria-label="Bản đồ các địa điểm hẹn hò" />
      {api && selected?.location && trips.some((t) => t.route?.encodedPolyline) && (
        <div className="map-views">
          <button onClick={() => focus(api.map, point(selected))}>
            <LocateFixed size={15} /> Điểm hẹn
          </button>
          <button onClick={() => showBounds(api.map, overview.current, point(selected))}>
            <Route size={15} /> Toàn tuyến
          </button>
        </div>
      )}
    </>
  )
}

export default function DateMap({
  config,
  places,
  selected,
  query,
  trips,
  open,
  hasPins,
  center,
  bounds,
  loading,
  children,
}) {
  const [failed, fail] = useState(false)
  const geo = config.mapProvider === 'geoapify'
  const interactive = config.mapsKey && !failed && hasPins && (!selected || selected.location)
  const text = selected ? addressOf(selected) : query
  return (
    <div className="map-panel">
      {geo ? (
        <React.Suspense fallback={<span>Đang tải bản đồ…</span>}>
          <OpenDateMap {...{ places, selected, trips, open, center, bounds, loading }}>
            {children}
          </OpenDateMap>
        </React.Suspense>
      ) : interactive ? (
        <Interactive
          config={config}
          places={places}
          selected={selected}
          trips={trips}
          open={open}
          onFail={fail}
        />
      ) : (
        <iframe
          className="map"
          title="Bản đồ Google Maps"
          src={mapsBase + '?' + new URLSearchParams({ q: text, hl: 'vi', output: 'embed' })}
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
        />
      )}
      {(geo || interactive) && (
        <a className="map-out" href={mapsUrl(text, selected?.id)} target="_blank" rel="noopener noreferrer">
          Mở trên Google Maps <ArrowUpRight size={16} />
        </a>
      )}
      {!interactive && trips.some((t) => t.route?.encodedPolyline) && (
        <span className="map-notice">Bản đồ nhúng chỉ hiển thị điểm hẹn.</span>
      )}
    </div>
  )
}
