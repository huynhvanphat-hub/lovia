import React, { useEffect, useRef, useState } from 'react'
import L from 'leaflet'
import { api } from './ui'
import 'leaflet/dist/leaflet.css'
import { LocateFixed, Route } from 'lucide-react'

const point = (loc) => [loc.latitude, loc.longitude]
function badge(label, color, selected = false) {
  const size = selected ? 38 : 31
  return L.divIcon({
    className: 'lovia-pin',
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: '<span style="background:' + color + '">' + label + '</span>',
  })
}

// Separate overlapping number badges while keeping a line to the real destination.
function separatePins(map, markers, places) {
  const connectors = L.layerGroup().addTo(map)
  function layout() {
    connectors.clearLayers()
    const used = []
    const size = map.getSize()
    markers.forEach((marker, i) => {
      const actual = point(places[i].location)
      const anchor = map.latLngToContainerPoint(actual)
      const free = (p) => used.every((other) => p.distanceTo(other) >= 34)
      let pos = anchor
      if (!free(anchor)) {
        for (let step = 0; step < 48; step++) {
          const angle = (step * Math.PI) / 8
          const radius = 36 * (1 + Math.floor(step / 16))
          const candidate = anchor.add([Math.cos(angle) * radius, Math.sin(angle) * radius]).round()
          if (
            candidate.x < 20 ||
            candidate.x > size.x - 20 ||
            candidate.y < 22 ||
            candidate.y > size.y - 44
          )
            continue
          if (free(candidate)) {
            pos = candidate
            break
          }
        }
      }
      used.push(pos)
      const target = pos === anchor ? actual : map.containerPointToLatLng(pos)
      marker.setLatLng(target)
      if (pos !== anchor)
        L.polyline([actual, target], {
          color: '#5c2eae',
          weight: 2,
          interactive: false,
        }).addTo(connectors)
    })
  }
  layout()
  map.on('zoomend resize', layout)
  return () => {
    map.off('zoomend resize', layout)
    connectors.remove()
  }
}

export default function OpenDateMap({ places, selected, trips, open, center, bounds, loading, children }) {
  const node = useRef(),
    instance = useRef(),
    onPick = useRef(open),
    extent = useRef()
  const [tileError, setTileError] = useState(false)
  const [lookup, setLookup] = useState('')
  onPick.current = open
  useEffect(() => {
    const map = L.map(node.current, { scrollWheelZoom: false, zoomControl: false }).setView(
      [10.775, 106.695],
      13
    )
    instance.current = map
    L.control.zoom({ position: 'bottomright' }).addTo(map)
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Powered by Geoapify</a>',
    })
    let loaded = false
    tiles.on('tileload', () => {
      loaded = true
      setTileError(false)
    })
    tiles.on('load', () => {
      if (!loaded) setTileError(true)
    })
    tiles.addTo(map)
    const resize = new ResizeObserver(() => map.invalidateSize())
    resize.observe(node.current)
    return () => {
      resize.disconnect()
      map.remove()
    }
  }, [])
  useEffect(() => {
    const map = instance.current
    setLookup('')
    if (loading) return
    let timer, controller, dot
    function cancel() {
      clearTimeout(timer)
      controller?.abort()
      dot?.remove()
      setLookup('')
    }
    function tap({ latlng }) {
      cancel()
      const { lat: latitude, lng: longitude } = latlng.wrap()
      const metersPerPixel = (156543 * Math.cos((latitude * Math.PI) / 180)) / 2 ** map.getZoom()
      const radius = Math.max(15, Math.min(120, Math.round(20 * metersPerPixel)))
      // Let Leaflet handle double-click zoom without sending a lookup.
      timer = setTimeout(async () => {
        dot = L.circleMarker(latlng, {
          radius: 8,
          color: '#fff',
          fillColor: '#6d34db',
          fillOpacity: 1,
          interactive: false,
        }).addTo(map)
        setLookup('Đang tìm địa điểm gần điểm chạm…')
        controller = new AbortController()
        const { signal } = controller
        try {
          const place = await api('/places/nearby', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ latitude, longitude, radius }),
            signal,
          })
          if (!signal.aborted) onPick.current(place)
        } catch (error) {
          if (!signal.aborted) {
            dot.remove()
            setLookup(error.message)
          }
        }
      }, 260)
    }
    map.on('click', tap).on('dblclick', cancel).on('dragstart', cancel)
    return () => {
      map.off('click', tap).off('dblclick', cancel).off('dragstart', cancel)
      cancel()
    }
  }, [places, selected, loading])
  useEffect(() => {
    const map = instance.current
    const group = L.featureGroup().addTo(map)
    const markers = places.map((place, i) => {
      const active = selected?.id === place.id
      return L.marker(point(place.location), {
        icon: badge(i + 1, active ? '#461499' : '#8046de', active),
        title: place.name,
        alt: place.name,
        zIndexOffset: active ? 1200 : 10,
      })
        .on('click', () => onPick.current(place))
        .addTo(group)
    })
    if (selected && !places.some((p) => p.id === selected.id)) {
      L.marker(point(selected.location), {
        icon: badge('✓', '#461499', true),
        title: selected.name,
        zIndexOffset: 1200,
      })
        .on('click', () => onPick.current(selected, true))
        .addTo(group)
    }
    if (!selected) {
      map.stop()
      const options = { padding: [36, 44], maxZoom: 16, animate: false }
      if (places.length) map.fitBounds(group.getBounds(), options)
      else if (bounds) {
        const [west, south, east, north] = bounds
        map.fitBounds(
          [
            [south, west],
            [north, east],
          ],
          options
        )
      } else if (center) map.setView(point(center), 13, { animate: false })
    }
    const cleanup = !selected && markers.length > 1 ? separatePins(map, markers, places) : null
    return () => {
      cleanup?.()
      group.remove()
    }
  }, [places, selected, center, bounds])
  function focus() {
    const map = instance.current
    const dest = point(selected.location)
    map.stop()
    map.setView(dest, Math.max(map.getZoom(), 16), { animate: false })
  }
  function overview() {
    instance.current
      .stop()
      .fitBounds(extent.current, { paddingTopLeft: [34, 62], paddingBottomRight: [34, 117], maxZoom: 16 })
  }
  useEffect(() => {
    if (!selected) return
    const group = L.layerGroup().addTo(instance.current)
    const lines = trips.filter((t) => t.route?.path?.length)
    const bounds = L.latLngBounds([point(selected.location)])
    const same = lines.length === 2 && L.latLng(lines[0].route.path[0]).equals(lines[1].route.path[0])
    lines.forEach((trip) => {
      const line = trip.route.path
      const weight = lines.length === 2 && trip.id === 'a' ? 10 : 5
      L.polyline(line, { color: '#fff', weight: weight + 3, opacity: 0.88, interactive: false }).addTo(
        group
      )
      L.polyline(line, { color: trip.color, weight, opacity: 1, interactive: false }).addTo(group)
      const start = L.marker(line[0], {
        icon: badge(trip.id === 'a' ? 'A' : 'B', trip.color),
        title: trip.label,
        zIndexOffset: 900,
      })
      if (same) start.options.icon.options.iconAnchor = trip.id === 'a' ? [31, 15] : [0, 15]
      start.addTo(group)
      line.forEach((p) => bounds.extend(p))
    })
    extent.current = bounds
    if (lines.length) overview()
    else focus()
    return () => {
      group.remove()
    }
  }, [selected, trips])
  return (
    <>
      <div ref={node} className="map leaflet-date" aria-label="Bản đồ địa điểm hẹn hò" />
      {selected && trips.some((t) => t.route?.path) && (
        <div className="map-views">
          <button onClick={focus}>
            <LocateFixed size={15} />
            Điểm hẹn
          </button>
          <button onClick={overview}>
            <Route size={15} />
            Toàn tuyến
          </button>
        </div>
      )}
      {loading || lookup || (tileError && !selected) ? (
        <span className="map-notice" role="status">
          {loading ? 'Đang tìm địa điểm…' : lookup || 'Chưa tải được nền bản đồ. Hãy thử mở Google Maps.'}
        </span>
      ) : (
        children
      )}
    </>
  )
}
