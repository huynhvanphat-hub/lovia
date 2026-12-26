import React, { useEffect, useId, useMemo, useRef, useState } from 'react'
import { MapPin, Navigation, ChevronDown, X, LoaderCircle, RotateCw } from 'lucide-react'
import { modes, travelers } from '../shared/travel'
import { communityPlace } from '../shared/travel'
import { api } from './ui'
import { addressOf, mapsUrl } from './DateMap'

function send(path, body, signal) {
  return api(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  })
}

export function AddressField({ value, change, label, kind, enabled, placeholder, geo }) {
  const id = useId()
  const [rows, setRows] = useState([])
  const [active, setActive] = useState(-1)
  const [focused, setFocused] = useState(false)
  const text = value.text.trim()
  const input = useRef()
  useEffect(() => {
    if (!enabled || !focused || value.placeId || text.length < 3) return
    const controller = new AbortController()
    const handle = setTimeout(async () => {
      try {
        const result = await send('/places/suggest', { input: text, kind }, controller.signal)
        if (!controller.signal.aborted) setRows(result)
      } catch {
        // A typed address can still be submitted when predictions are unavailable.
        if (!controller.signal.aborted) setRows([])
      }
    }, 350)
    return () => {
      clearTimeout(handle)
      controller.abort()
    }
  }, [focused, text, enabled, kind, value.placeId])
  function hide() {
    setFocused(false)
    setActive(-1)
    setRows([])
  }
  function choose(row) {
    hide()
    change({ text: row.text, placeId: row.id, location: row.location, areaOrigin: row.areaOrigin })
  }
  function type(text) {
    change({ text, placeId: undefined, location: undefined, areaOrigin: false })
    setFocused(true)
    setActive(-1)
    setRows([])
  }
  const expanded = Boolean(focused && rows.length)
  function key(e) {
    if (e.key === 'Escape' && expanded) {
      e.preventDefault()
      hide()
      return
    }
    if (expanded && ['ArrowUp', 'ArrowDown'].includes(e.key)) {
      e.preventDefault()
      setActive((i) => (e.key === 'ArrowUp' ? (i <= 0 ? rows.length - 1 : i - 1) : (i + 1) % rows.length))
    }
    if (e.key === 'Enter') {
      if (expanded && active >= 0) {
        e.preventDefault()
        choose(rows[active])
      } else {
        hide()
        if (kind === 'origin') e.currentTarget.blur()
      }
    }
  }
  return (
    <div className="address-field">
      <input
        ref={input}
        value={value.text}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={expanded ? id : undefined}
        aria-activedescendant={expanded && active >= 0 ? id + '-' + active : undefined}
        aria-label={label}
        placeholder={placeholder}
        maxLength={kind === 'area' ? 150 : 200}
        autoComplete="off"
        onChange={(e) => type(e.target.value)}
        onKeyDown={key}
        onFocus={() => setFocused(true)}
        onBlur={hide}
      />
      {value.text && (
        <button
          type="button"
          className="clear-field"
          aria-label={'Xóa ' + label.toLowerCase()}
          onClick={() => {
            type('')
            input.current.focus()
          }}
        >
          <X size={15} />
        </button>
      )}
      {expanded && (
        <div className="predictions">
          <div role="listbox" id={id} aria-label={'Gợi ý ' + label.toLowerCase()}>
            {rows.map((row, i) => (
              <button
                type="button"
                role="option"
                tabIndex={-1}
                aria-selected={i === active}
                key={row.id}
                id={id + '-' + i}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => choose(row)}
              >
                <MapPin size={15} />
                {row.text}
              </button>
            ))}
          </div>
          <small translate="no">{geo ? 'Powered by Geoapify' : 'Google Maps'}</small>
        </div>
      )}
    </div>
  )
}

export const initialOrigins = () => travelers.map((t) => ({ ...t, text: '', mode: 'TWO_WHEELER' }))

function Badge({ trip }) {
  return (
    <span className="traveler" style={{ backgroundColor: trip.color }} aria-hidden="true">
      {trip.id.toUpperCase()}
    </span>
  )
}

export function TripInputs({ origins, change, enabled, connected, geo }) {
  return (
    <section className="trip-inputs" aria-label="Điểm xuất phát">
      <div className="trip-heading">
        <h3>Điểm xuất phát</h3>
        <small>
          {connected && geo
            ? 'Nhập hai địa chỉ để tìm quanh điểm giữa nếu chưa chọn khu vực riêng.'
            : connected
              ? 'Nhập một hoặc cả hai địa chỉ để so sánh đường đi'
              : 'Nhập địa chỉ để mở chỉ đường riêng cho từng người trên Google Maps'}
        </small>
      </div>
      <div className="trip-fields">
        {origins.map((trip, i) => {
          const label = i === 0 ? 'Địa chỉ của bạn' : 'Địa chỉ người ấy'
          return (
            <div className="origin-row" key={trip.id}>
              <Badge trip={trip} />
              <AddressField
                kind="origin"
                geo={geo}
                enabled={enabled}
                placeholder={label}
                label={label}
                value={trip}
                change={(value) => change(i, value)}
              />
              <label className="mode-select">
                {modes[trip.mode].name}
                <ChevronDown size={15} />
                <select
                  aria-label={'Phương tiện của ' + trip.label.toLowerCase()}
                  value={trip.mode}
                  onChange={(e) => change(i, { mode: e.target.value })}
                >
                  {Object.entries(modes).map(([mode, info]) => (
                    <option key={mode} value={mode}>
                      {info.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          )
        })}
      </div>
    </section>
  )
}

// Only keep results for the current two endpoints. Editing B need not bill A again.
export function useTrips(origins, selected, enabled) {
  const destinationId = selected?.id
  const [completed, setCompleted] = useState([])
  const previous = useRef(completed)
  const items = useMemo(
    () =>
      origins
        .filter((t) => t.text.trim())
        .map((t) => {
          const origin = {
            id: t.id,
            mode: t.mode,
            ...(t.location
              ? { location: t.location }
              : t.placeId
                ? { placeId: t.placeId }
                : { address: t.text.trim() }),
          }
          return { trip: t, origin, key: JSON.stringify([destinationId, origin]) }
        }),
    [origins, destinationId]
  )
  const [retry, setRetry] = useState(0)
  useEffect(() => {
    if (!enabled || !destinationId || !items.length) {
      if (previous.current.length) {
        previous.current = []
        setCompleted(previous.current)
      }
      return
    }
    const kept = previous.current.filter((r) => items.some((i) => i.key === r.key) && !r.route.error)
    if (kept.length !== previous.current.length) {
      previous.current = kept
      setCompleted(kept)
    }
    const needed = items.filter((i) => !kept.some((r) => r.key === i.key))
    if (!needed.length) return
    const controller = new AbortController()
    const handle = setTimeout(
      async () => {
        let results
        try {
          results = await send(
            '/routes',
            {
              destinationId,
              ...(communityPlace(selected) ? { destination: selected.location } : {}),
              origins: needed.map((i) => i.origin),
            },
            controller.signal
          )
        } catch (error) {
          results = needed.map((i) => ({ id: i.origin.id, error: error.message }))
        }
        if (controller.signal.aborted) return
        const next = needed.map((i) => ({
          key: i.key,
          route: results.find((r) => r.id === i.origin.id) ?? { error: 'Thiếu kết quả chỉ đường.' },
        }))
        previous.current = [...kept, ...next]
        setCompleted(previous.current)
      },
      needed.some((i) => i.origin.address) ? 800 : 180
    )
    return () => {
      clearTimeout(handle)
      controller.abort()
    }
  }, [items, enabled, destinationId, retry, selected])
  const trips = useMemo(
    () => items.map((i) => ({ ...i.trip, route: completed.find((r) => r.key === i.key)?.route })),
    [items, completed]
  )
  return [trips, () => setRetry((r) => r + 1)]
}

const km = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 1 })
function distance(meters) {
  return meters < 1000 ? Math.round(meters) + ' m' : km.format(meters / 1000) + ' km'
}
function duration(seconds) {
  const mins = Math.ceil(seconds / 60)
  return mins < 60
    ? mins + ' phút'
    : Math.floor(mins / 60) + ' giờ' + (mins % 60 ? ' ' + (mins % 60) + ' phút' : '')
}
export function TripSummary({ trips, selected, enabled, retry, query, external }) {
  if (!trips.length || (!selected && !external)) return null
  const valid = trips.filter((t) => t.route && !t.route.error)
  const diff =
    valid.length === 2 ? Math.abs(valid[0].route.distanceMeters - valid[1].route.distanceMeters) : null
  return (
    <section className="trip-summary" aria-label="Khoảng cách đến điểm hẹn" aria-live="polite">
      <div className="trip-fields">
        {trips.map((t) => (
          <div key={t.id} className="trip-stat">
            <Badge trip={t} />
            <div>
              <strong>
                {t.label} · {modes[t.mode].name}
              </strong>
              {enabled &&
                selected &&
                (!t.route ? (
                  <span>
                    <LoaderCircle className="spin" size={15} /> Đang tính…
                  </span>
                ) : t.route.error ? (
                  <span className="route-error">{t.route.error}</span>
                ) : (
                  <span>
                    {distance(t.route.distanceMeters)} · {t.route.traffic === 'approximated' && 'khoảng '}
                    {duration(t.route.durationSeconds)}
                  </span>
                ))}
              {(t.route?.areaOrigin || t.areaOrigin) && selected && (
                <small>
                  Đang tính từ một điểm đại diện của khu vực. Nhập số nhà và tên đường để tính sát hơn.
                </small>
              )}
            </div>
            <a
              className="textbtn"
              href={mapsUrl(
                communityPlace(selected) && selected.location
                  ? [selected.location.latitude, selected.location.longitude].join(',')
                  : selected
                    ? addressOf(selected)
                    : query,
                selected?.id,
                true,
                t
              )}
              target="_blank"
              rel="noreferrer"
              aria-label={'Chỉ đường cho ' + t.label.toLowerCase()}
            >
              <Navigation size={15} />
              {communityPlace(selected) ? 'Google Maps' : 'Chỉ đường'}
            </a>
          </div>
        ))}
      </div>
      {diff != null && (
        <strong className="distance-diff">
          {diff ? 'Chênh lệch quãng đường · ' + distance(diff) : 'Hai bạn đi quãng đường bằng nhau'}
        </strong>
      )}
      {trips.some((t) => t.route?.error) && (
        <button onClick={retry} className="textbtn">
          <RotateCw size={14} /> Thử lại tuyến bị lỗi
        </button>
      )}
      {!enabled && <small>Mở Google Maps để xem quãng đường từ từng địa chỉ.</small>}
      {valid.some((t) => t.route.traffic === 'approximated') && (
        <small>
          Geoapify ước tính thời gian theo mức độ đông xe thường gặp. Mở Google Maps để đối chiếu với giao
          thông hiện tại.
        </small>
      )}
      {communityPlace(selected) && valid.length > 0 && valid.every((t) => t.mode === 'WALK') && (
        <small>Thời gian đi bộ do Geoapify ước tính.</small>
      )}
      {!communityPlace(selected) && valid.some((t) => t.mode !== 'DRIVE') && (
        <small>
          Đường xe máy và đi bộ đang trong giai đoạn thử nghiệm, có thể thiếu vỉa hè hoặc lối đi phù hợp.
          Hãy kiểm tra biển báo thực tế.
        </small>
      )}
    </section>
  )
}
