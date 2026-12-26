import React, { useState, useEffect, useMemo, useRef } from 'react'
import {
  MapPin,
  Search,
  Star,
  Navigation,
  ArrowUpRight,
  LoaderCircle,
  X,
  Coffee,
  Palette,
  House,
  Hotel,
  Flame,
  Soup,
  Film,
  Utensils,
  TreePine,
  Landmark,
  MessageCircle,
  ChevronRight,
  ChevronDown,
  LocateFixed,
} from 'lucide-react'
import { communityPlace } from '../shared/travel'
import { api } from './ui'
import { PlaceVideos, ReviewSearch } from './PlaceVideos'
import MapImport from './MapImport'
import LoviaReviews from './LoviaReviews'
import DateMap, { addressOf, mapsUrl } from './DateMap'
import { AddressField, TripInputs, initialOrigins, useTrips, TripSummary } from './TripPlanner'
import './places.css'

function Score({ place }) {
  return (
    <span className="rating">
      <Star size={16} fill="#ffb228" color="#ffb228" />
      {place.rating
        ? place.rating.toLocaleString('vi-VN') +
          ' (' +
          (place.count ?? 0).toLocaleString('vi-VN') +
          ' đánh giá)'
        : communityPlace(place)
          ? 'Chưa có đánh giá Lovia'
          : 'Chưa có đánh giá'}
    </span>
  )
}
function Provider({ place }) {
  return place.providers?.map((p, i) => (
    <small key={i}>
      {p.providerUri ? (
        <a href={p.providerUri} target="_blank" rel="noreferrer">
          {p.provider}
        </a>
      ) : (
        p.provider
      )}
    </small>
  ))
}

function Scope({ place }) {
  const notes = []
  if (place.activity) notes.push(place.activity)
  if (place.source === 'lovia' && !place.activity) notes.push('Đã lưu trong Lovia')
  if (place.alternative) notes.push('Gợi ý tương tự')
  if (place.expandedKm != null)
    notes.push('Mở rộng · ' + place.expandedKm.toLocaleString('vi-VN') + ' km từ tâm khu vực')
  return notes.length ? <span className="place-scope">{notes.join(' · ')}</span> : null
}

function Details({ selected, close, onScore, videosEnabled }) {
  const [data, setData] = useState()
  const [error, setError] = useState('')
  const [attempt, reload] = useState(0)
  useEffect(() => {
    if (selected.pin) return
    const controller = new AbortController()
    setError('')
    api('/places/' + encodeURIComponent(selected.id), { signal: controller.signal })
      .then((result) => {
        if (!controller.signal.aborted) setData(result)
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message)
      })
    return () => controller.abort()
  }, [selected.id, attempt])
  const place = data ? { ...selected, ...data } : selected
  const retry = () => reload((i) => i + 1)
  return (
    <section className="details" aria-label="Thông tin điểm hẹn">
      <div className="details-top">
        <div>
          <small>Điểm hẹn đã chọn</small>
          <h2>{place.name}</h2>
          <Scope place={place} />
          {!place.pin && <Score place={place} />}
          <p>{place.address}</p>
          {place.website && (
            <a href={place.website} className="textbtn" target="_blank" rel="noreferrer">
              Thông tin workshop <ArrowUpRight size={14} />
            </a>
          )}
          <Provider place={place} />
        </div>
        <a
          className="primary"
          href={mapsUrl(addressOf(place), place.id, true)}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation size={16} /> Chỉ đường
        </a>
        <button className="round" aria-label="Đóng chi tiết" onClick={close}>
          <X size={17} />
        </button>
      </div>
      {place.pin ? (
        <p>Tọa độ đã chọn · {addressOf(place)}</p>
      ) : (
        <>
          <PlaceVideos place={place} enabled={videosEnabled} />
          <h3>{communityPlace(place) ? 'Đánh giá từ cộng đồng Lovia' : 'Đánh giá từ Google Maps'}</h3>
          {error ? (
            <p className="error" role="alert">
              {error}{' '}
              <button className="textbtn" onClick={retry}>
                Thử lại
              </button>
            </p>
          ) : !place.reviews ? (
            <LoaderCircle className="spin" />
          ) : communityPlace(place) ? (
            <LoviaReviews
              place={place}
              updated={(result) => {
                setData(result)
                onScore(result)
              }}
            />
          ) : (
            <>
              {!place.reviews.length ? (
                <p>Chưa có bình luận để hiển thị.</p>
              ) : (
                <small>Sắp xếp theo độ liên quan</small>
              )}
              <div className="review-list">
                {place.reviews.map((r, i) => (
                  <div className="review" key={i}>
                    <a className="author" href={r.profile} target="_blank" rel="noreferrer">
                      {r.photo && <img src={r.photo} alt="" referrerPolicy="no-referrer" />}
                      {r.author || 'Người dùng Google'}
                    </a>
                    <span className="rating">
                      <Star size={15} fill="#ffb228" color="#ffb228" />
                      {r.rating} · {r.time}
                    </span>
                    <p>{r.text}</p>
                    {r.url && (
                      <a href={r.url} target="_blank" rel="noreferrer">
                        Xem bản gốc
                      </a>
                    )}
                    {r.flag && (
                      <a href={r.flag} target="_blank" rel="noreferrer">
                        Báo cáo nội dung
                      </a>
                    )}
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      )}
      <a
        className="textbtn"
        href={place.url || mapsUrl(addressOf(place), place.id)}
        target="_blank"
        rel="noreferrer"
      >
        Xem trên Google Maps <ArrowUpRight size={16} />
      </a>
    </section>
  )
}

const suggestions = [
  ['Cà phê', Coffee],
  ['Tô tượng', Palette],
  ['Quán nướng', Flame],
  ['Lẩu', Soup],
  ['Rạp chiếu phim', Film],
  ['Nhà hàng lãng mạn', Utensils],
  ['Công viên', TreePine],
  ['Bảo tàng', Landmark],
  ['Hotel', Hotel],
  ['Homestay', House],
]
const defaultArea = 'TP. Hồ Chí Minh'
const providerNames = { lovia: 'Lovia', geoapify: 'Geoapify', goong: 'Goong' }

function PlaceList({ places, selected, open, minimum, filter, order, sort, geo }) {
  return (
    <section className="places-list" aria-label="Danh sách địa điểm">
      <div className="results-top">
        <div>
          <h2>Địa điểm đề xuất</h2>
          <small>
            {places.length} kết quả từ{' '}
            <span translate="no">
              {geo ? providerNames[places[0]?.source] || 'Geoapify' : 'Google Maps'}
            </span>
            {geo && ' · Điểm sao của cộng đồng Lovia'}
          </small>
        </div>
        <div className="place-filters">
          <label>
            <Star size={15} fill="#fbb23a" color="#fbb23a" />
            <select
              value={minimum}
              aria-label="Lọc theo số sao"
              onChange={(e) => filter(Number(e.target.value))}
            >
              <option value={0}>Tất cả sao</option>
              <option value={4}>Từ 4 sao</option>
              <option value={4.5}>Từ 4,5 sao</option>
            </select>
            <ChevronDown size={15} />
          </label>
          <label>
            <select value={order} aria-label="Sắp xếp địa điểm" onChange={(e) => sort(e.target.value)}>
              <option value="stars">Sao cao nhất</option>
              <option value="count">Nhiều đánh giá nhất</option>
              <option value="relevance">Phù hợp nhất</option>
            </select>
            <ChevronDown size={15} />
          </label>
        </div>
      </div>
      {geo && places[0]?.source !== 'lovia' && !minimum && places.length > 0 && places.length < 5 && (
        <p className="scope-hint">
          Chỉ tìm thấy {places.length} địa điểm sau khi mở rộng tìm kiếm. Thử thay đổi khu vực hoặc từ khóa.
        </p>
      )}
      {geo && places.some((p) => p.expandedKm != null || p.alternative) && (
        <p className="scope-hint">
          Chưa đủ 5 kết quả trong khu vực. Các gợi ý bổ sung được đánh dấu bên dưới. Khoảng cách tính theo
          đường thẳng từ tâm khu vực.
        </p>
      )}
      {!places.length && (
        <p className="no-match">
          Không có địa điểm đạt mức sao này.{' '}
          <button className="textbtn" onClick={() => filter(0)}>
            Bỏ bộ lọc
          </button>
        </p>
      )}
      <div className="place-grid">
        {places.map((place, i) => (
          <article className={'place-card' + (selected?.id === place.id ? ' chosen' : '')} key={place.id}>
            <button className="place" onClick={() => open(place)} aria-pressed={selected?.id === place.id}>
              <b>{i + 1}</b>
              <span>
                <strong>{place.name}</strong>
                <Scope place={place} />
                <Score place={place} />
                <small>{place.address}</small>
              </span>
              <ChevronRight size={17} />
            </button>
            <Provider place={place} />
            <div className="place-actions">
              <button className="textbtn" onClick={() => open(place, true)}>
                <MessageCircle size={15} />
                Xem bình luận
              </button>
              <ReviewSearch place={place} compact />
              <a
                className="textbtn"
                target="_blank"
                rel="noreferrer"
                href={mapsUrl(addressOf(place), place.id, true)}
              >
                <Navigation size={15} />
                Chỉ đường
              </a>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}

export default function Places({ config }) {
  const [area, setArea] = useState({ text: defaultArea })
  const [value, setValue] = useState('')
  const [query, setQuery] = useState('')
  const [notice, setNotice] = useState('')
  const [searched, setSearched] = useState('')
  const [bounds, setBounds] = useState(null)
  const geo = config.mapProvider === 'geoapify'
  const [places, setPlaces] = useState([])
  const [selected, select] = useState(null)
  const [origins, setOrigins] = useState(() =>
    initialOrigins().map((origin, index) => {
      const person = index === 0 ? config.user : config.user?.partner
      return geo && person?.default_lat != null && person.default_lng != null
        ? {
            ...origin,
            text: 'Vị trí mặc định · ' + person.name,
            location: { latitude: person.default_lat, longitude: person.default_lng },
          }
        : origin
    })
  )
  const [minimum, setMinimum] = useState(0)
  const [order, sort] = useState('stars')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const request = useRef()
  const pane = useRef()
  const details = useRef()
  const [trips, retry] = useTrips(origins, selected, config.routesEnabled)
  useEffect(() => () => request.current?.abort(), [])
  const visible = useMemo(() => {
    const rows = places.filter((p) => (p.rating ?? 0) >= minimum)
    const stars = (a, b) => (b.rating ?? 0) - (a.rating ?? 0)
    const count = (a, b) => (b.count ?? 0) - (a.count ?? 0)
    if (order === 'stars') rows.sort((a, b) => stars(a, b) || count(a, b))
    if (order === 'count') rows.sort((a, b) => count(a, b) || stars(a, b))
    if (order !== 'relevance')
      rows.sort(
        (a, b) =>
          Number(!!a.alternative) - Number(!!b.alternative) ||
          Number(a.expandedKm != null) - Number(b.expandedKm != null)
      )
    return rows
  }, [places, minimum, order])
  function filter(n) {
    setMinimum(n)
    if (selected && (selected.rating ?? 0) < n) select(null)
  }
  function reveal(ref) {
    requestAnimationFrame(() =>
      ref.current?.scrollIntoView({
        behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
        block: 'start',
      })
    )
  }
  function open(place, reviews = false) {
    select({ ...place })
    reveal(reviews ? details : pane)
  }
  function changeArea(next) {
    setArea(next)
    if (!geo) return
    request.current?.abort()
    setLoading(false)
    setBounds(null)
    setPlaces([])
    setQuery('')
    setNotice('')
    setSearched('')
    setError('')
    select(null)
  }
  async function search(text) {
    request.current?.abort()
    select(null)
    setError('')
    setPlaces([])
    setMinimum(0)
    setBounds(null)
    const term = text.trim() || 'Địa điểm hẹn hò'
    const region = area.text.trim()
    const full = [term, region].filter(Boolean).join(', ')
    setQuery(full)
    setSearched(text.trim())
    setNotice('')
    if (!config.placesEnabled) {
      reveal(pane)
      return
    }
    const controller = new AbortController()
    request.current = controller
    setLoading(true)
    const params = new URLSearchParams({ q: term })
    if (geo) params.set('view', 'map')
    if (region) params.set('area', region)
    if (area.placeId) params.set('areaId', area.placeId)
    try {
      const pair = geo && origins.every((t) => t.text.trim())
      const results = pair
        ? await api('/places/search', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            signal: controller.signal,
            body: JSON.stringify({
              ...Object.fromEntries(params),
              origins: origins.map((t) =>
                t.location ? { location: t.location } : { address: t.text.trim() }
              ),
            }),
          })
        : await api('/places?' + params, { signal: controller.signal })
      if (!controller.signal.aborted) {
        setPlaces(Array.isArray(results) ? results : results.places)
        setBounds(results.bounds ?? null)
        setNotice(results.notice || '')
        if (results.area) setQuery(term)
      }
    } catch (e) {
      if (!controller.signal.aborted) setError(e.message)
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false)
        reveal(pane)
      }
    }
  }
  const target = query || 'Địa điểm hẹn hò, ' + (area.text.trim() || defaultArea)
  const external = !config.placesEnabled || !!error || (!loading && Boolean(query) && !places.length)
  return (
    <div className="page places">
      <h1>Địa điểm hẹn hò</h1>
      <form
        className="venue-search"
        role="search"
        onSubmit={(e) => {
          e.preventDefault()
          search(value)
        }}
      >
        <div className="area-box">
          <MapPin size={19} />
          <div className="area-entry">
            <span>Khu vực muốn đến</span>
            <AddressField
              value={area}
              change={changeArea}
              enabled={config.placesEnabled}
              kind="area"
              geo={geo}
              label="Khu vực muốn đến"
              placeholder="Quận 5, TP. Hồ Chí Minh"
            />
          </div>
        </div>
        <div className="venue-term">
          <Search size={19} />
          <input
            aria-label="Tìm địa điểm"
            value={value}
            placeholder="Tên địa điểm, workshop, khách sạn tại Vũng Tàu…"
            maxLength={100}
            onChange={(e) => setValue(e.target.value)}
          />
          {value && (
            <button
              type="button"
              className="clear-field"
              aria-label="Xóa tìm kiếm"
              onClick={() => setValue('')}
            >
              <X size={16} />
            </button>
          )}
          <button type="submit" className="primary" aria-label="Tìm kiếm">
            {loading ? <LoaderCircle size={18} className="spin" /> : <Search size={17} />}
            <span>Tìm kiếm</span>
          </button>
        </div>
      </form>
      <div className="pills">
        {suggestions.map(([name, Icon]) => (
          <button
            key={name}
            className={name === value ? 'selected' : ''}
            onClick={() => {
              setValue(name)
              search(name)
            }}
          >
            <Icon size={16} />
            {name}
          </button>
        ))}
      </div>
      <TripInputs
        geo={geo}
        origins={origins}
        connected={config.placesEnabled && config.routesEnabled}
        enabled={config.placesEnabled}
        change={(index, patch) =>
          setOrigins((items) => items.map((trip, i) => (i === index ? { ...trip, ...patch } : trip)))
        }
      />
      <div ref={pane} className="map-anchor">
        {notice && (
          <p className="search-notice" role="status">
            <MapPin size={17} />
            {notice}
          </p>
        )}
        <DateMap
          config={config}
          hasPins={places.some((p) => p.location)}
          places={visible}
          selected={selected}
          trips={trips}
          query={target}
          open={open}
          bounds={bounds}
          center={area.location}
          loading={loading}
        >
          {geo && selected && (
            <div className="map-preview" aria-live="polite">
              <button type="button" className="preview-info" onClick={() => reveal(details)}>
                <strong>{selected.name}</strong>
                <span>
                  {selected.distance != null && `Cách điểm chạm ${selected.distance} m · `}
                  {selected.address}
                </span>
                <span className="preview-link">
                  Xem chi tiết <ChevronRight size={14} />
                </span>
              </button>
              {!selected.pin && <ReviewSearch place={selected} compact />}
              <button className="round" aria-label="Đóng thẻ trên bản đồ" onClick={() => select(null)}>
                <X size={16} />
              </button>
            </div>
          )}
        </DateMap>
        <TripSummary
          trips={trips}
          selected={selected}
          enabled={config.routesEnabled && !!selected}
          retry={retry}
          query={target}
          external={external && Boolean(query)}
        />
      </div>
      {geo && !loading && (
        <MapImport
          managed={config.accountsEnabled}
          key={query}
          term={searched}
          onSave={(place) => {
            request.current?.abort()
            setMinimum(0)
            setError('')
            setQuery(place.name)
            setValue(place.name)
            setSearched(place.name)
            setPlaces([place])
            setBounds(null)
            setNotice('Đã lưu địa điểm. Lần sau bạn có thể tìm bằng tên hoặc từ khóa đã lưu.')
            open(place)
          }}
        />
      )}
      <div ref={details} className="details-anchor">
        {selected && (
          <Details
            key={selected.id}
            videosEnabled={config.placeVideosEnabled}
            selected={selected}
            close={() => select(null)}
            onScore={({ id, rating, count }) => {
              setPlaces((items) => items.map((p) => (p.id === id ? { ...p, rating, count } : p)))
              select((current) => (current?.id === id ? { ...current, rating, count } : current))
              if ((rating ?? 0) < minimum) setMinimum(0)
            }}
          />
        )}
      </div>
      {loading ? (
        <div className="place-empty" role="status">
          <LoaderCircle className="spin" />
          Đang tìm địa điểm…
        </div>
      ) : places.length ? (
        <PlaceList {...{ geo, places: visible, selected, open, minimum, filter, order, sort }} />
      ) : (
        <section className="place-empty">
          <LocateFixed size={22} />
          <div>
            <h3>{query || 'Hôm nay mình đi đâu?'}</h3>
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <p>
              {!config.placesEnabled
                ? 'Mở Google Maps để xem danh sách và đánh giá. Cần kết nối Google Places để xem ngay trong Lovia.'
                : error
                  ? 'Thử tìm lại hoặc tiếp tục trên Google Maps.'
                  : query
                    ? 'Chưa có kết quả. Thử tên đường hoặc khu vực khác.'
                    : geo
                      ? 'Tìm địa điểm hoặc chạm trực tiếp trên bản đồ để xem chi tiết.'
                      : 'Chọn gợi ý hoặc tìm địa điểm để xem đánh giá và so sánh quãng đường.'}
            </p>
          </div>
          <a className="soft" href={mapsUrl(target)} target="_blank" rel="noreferrer">
            Tìm trên Google Maps <ArrowUpRight size={16} />
          </a>
          {query && external && !trips.length && (
            <a className="textbtn" href={mapsUrl(target, null, true)} target="_blank" rel="noreferrer">
              <Navigation size={16} /> Chỉ đường trên Google Maps
            </a>
          )}
        </section>
      )}
    </div>
  )
}
