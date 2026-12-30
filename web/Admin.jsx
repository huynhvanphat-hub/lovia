import React, { useState, useEffect, useRef } from 'react'
import { Plus, Search, Clapperboard, MapPin, Users, ArrowLeft, Play, Square } from 'lucide-react'
import { restart, useMusicRange } from './musicRange'
import { rangeError } from '../shared/music-range'
import { api, Modal } from './ui'
import { send } from './Account'
import { normalize } from '../shared/search'

const tabs = {
  templates: ['Mẫu video', Clapperboard],
  places: ['Địa điểm', MapPin],
  users: ['Tài khoản', Users],
}
const fields = {
  templates: [
    ['title', 'Tên mẫu'],
    ['url', 'Link mẫu CapCut hoặc TikTok', 'url'],
    ['preview_url', 'Ảnh bìa HTTPS hoặc MP4 cục bộ'],
    ['tags', 'Chủ đề, cách nhau bằng dấu phẩy'],
    ['music_name', 'Tên nhạc'],
    ['badge', 'Nhãn'],
    ['duration', 'Thời lượng (giây)', 'number'],
    ['photo_count', 'Số ảnh hoặc đoạn', 'number'],
  ],
  places: [
    ['name', 'Tên địa điểm'],
    ['address', 'Địa chỉ'],
    ['lat', 'Vĩ độ', 'number'],
    ['lng', 'Kinh độ', 'number'],
    ['category', 'Loại địa điểm'],
    ['tiktok_url', 'Link TikTok review (tùy chọn)', 'url'],
  ],
}
function MusicRange({ item }) {
  const player = useRef(null)
  const [start, setStart] = useState(String(item.music_start ?? 0))
  const [end, setEnd] = useState(String(item.music_end ?? ''))
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [length, setLength] = useState(null)
  const src = /^\/previews\/[\w-]+\.mp4$/.test(item.preview_url) ? item.preview_url : null
  const from = Number(start)
  const to = end === '' ? null : Number(end)
  const invalid = rangeError(from, to) || (length && from >= length ? 'Mốc bắt đầu nằm ngoài video.' : '')
  useMusicRange(player, !invalid && src, from, to, false)
  function update(set, value) {
    player.current?.pause()
    setError('')
    set(value)
  }
  function listen() {
    if (playing) return player.current.pause()
    setError('')
    restart(player.current, from).catch((e) => {
      if (e.name !== 'AbortError') setError('Không phát được bản nghe thử. Hãy kiểm tra tệp MP4.')
    })
  }
  return (
    <fieldset className="music-range">
      <legend>Đoạn nhạc (giây)</legend>
      <div>
        <label>
          Bắt đầu (giây)
          <input
            name="music_start"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="0"
            value={start}
            onChange={(e) => update(setStart, e.target.value)}
          />
        </label>
        <label>
          Kết thúc (giây)
          <input
            name="music_end"
            type="number"
            min="0"
            step="any"
            inputMode="decimal"
            placeholder="Hết video"
            value={end}
            onChange={(e) => update(setEnd, e.target.value)}
          />
        </label>
      </div>
      <small>
        Để trống mốc kết thúc để phát đến hết video
        {length ? ' (' + length.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' giây)' : ''}.
      </small>
      {src ? (
        <>
          <audio
            ref={player}
            src={src}
            preload="metadata"
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={(e) => setLength(e.currentTarget.duration)}
            onError={() => setError('Không tải được âm thanh của mẫu này.')}
          />
          <button type="button" className="textbtn" onClick={listen} disabled={!!invalid}>
            {playing ? (
              <>
                <Square size={16} />
                Dừng nghe thử
              </>
            ) : (
              <>
                <Play size={16} />
                Nghe thử đoạn nhạc
              </>
            )}
          </button>
        </>
      ) : (
        <small>Mẫu này chưa có bản nghe thử có tiếng.</small>
      )}
      {(invalid || error) && <small role="alert">{invalid || error}</small>}
    </fieldset>
  )
}

export default function Admin({ user, refresh, globalVisibility }) {
  const [tab, setTab] = useState('templates')
  const [list, setList] = useState([])
  const [filter, setFilter] = useState(() => new URLSearchParams(location.search).get('template') || '')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [busy, setBusy] = useState(false)
  const [editing, setEditing] = useState(null)
  const [revision, reload] = useState(0)
  const endpoint = '/admin/' + tab
  useEffect(() => {
    const c = new AbortController()
    setBusy(true)
    api(endpoint, { signal: c.signal })
      .then((data) => {
        if (!c.signal.aborted) setList(data)
      })
      .catch((e) => {
        if (!c.signal.aborted) setError(e.message)
      })
      .finally(() => {
        if (!c.signal.aborted) setBusy(false)
      })
    return () => c.abort()
  }, [endpoint, revision])
  const visible = list.filter((t) =>
    normalize(
      [t.id, t.name, t.title, t.tags, t.email, t.address, t.category, t.music_name].join(' ')
    ).includes(normalize(filter))
  )
  async function change(row, method, body) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await send(endpoint + (row.id ? '/' + encodeURIComponent(row.id) : ''), method, body)
      if (tab === 'templates' && body.music_start !== undefined) {
        setNotice(
          'Đã lưu đoạn nhạc của “' +
            row.title +
            '”' +
            (globalVisibility ? ' cho tất cả người dùng.' : ' trên máy này.')
        )
      } else if (tab === 'templates' && method === 'PATCH') {
        setNotice(
          (body.is_active ? 'Đã bật' : 'Đã ẩn') +
            ' “' +
            row.title +
            '”' +
            (globalVisibility ? ' cho tất cả người dùng.' : ' trên máy này.')
        )
      }
      setEditing(null)
      reload((i) => i + 1)
      refresh()
    } catch (e) {
      setError(e.message)
      setBusy(false)
    }
  }
  function submit(e) {
    e.preventDefault()
    const values = Object.fromEntries(new FormData(e.currentTarget))
    for (const [key, , type] of fields[tab]) if (type === 'number') values[key] = Number(values[key])
    if (tab === 'templates' && editing.id) {
      values.music_start = Number(values.music_start)
      values.music_end = values.music_end === '' ? null : Number(values.music_end)
      const error = rangeError(values.music_start, values.music_end)
      if (error) return setError(error)
      const audio = e.currentTarget.querySelector('audio')
      if (audio && values.music_start >= audio.duration) return setError('Mốc bắt đầu nằm ngoài video.')
      audio?.pause()
      if (fields.templates.every(([k]) => values[k] === editing[k]))
        return change(editing, 'PATCH', { music_start: values.music_start, music_end: values.music_end })
    }
    change(editing, editing.id ? 'PUT' : 'POST', values)
  }
  const status = (t) =>
    tab === 'places'
      ? t.status === 'pending'
        ? 'Chờ duyệt'
        : 'Đã duyệt'
      : tab === 'users'
        ? !t.is_verified
          ? 'Chờ xác minh email'
          : t.is_active
            ? 'Hoạt động'
            : 'Đã khóa'
        : t.is_active
          ? 'Đang hiện'
          : 'Đã ẩn'
  return (
    <section className="manage">
      <a href="#home" className="textbtn">
        <ArrowLeft size={16} />
        Về trang chủ
      </a>
      <h1>Quản trị Lovia</h1>
      {tab === 'templates' && (
        <p className="manage-scope" role="status">
          {notice ||
            (globalVisibility
              ? 'Đoạn nhạc và trạng thái ẩn hiện áp dụng cho tất cả người dùng.'
              : 'Máy này chưa kết nối đồng bộ mẫu với website.')}
        </p>
      )}
      <div className="manage-tabs">
        {Object.entries(tabs).map(([k, [label, Icon]]) => (
          <button
            key={k}
            disabled={busy}
            aria-pressed={k === tab}
            onClick={() => {
              setList([])
              setFilter('')
              setTab(k)
              setError('')
              setNotice('')
            }}
          >
            <Icon size={18} />
            {label}
          </button>
        ))}
      </div>
      <div className="manage-tools">
        <label>
          <Search size={17} />
          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder={'Tìm ' + tabs[tab][0].toLowerCase()}
          />
        </label>
        {tab !== 'users' && (
          <button
            className="primary"
            onClick={() => {
              setEditing({ badge: 'Mới' })
              setError('')
            }}
          >
            <Plus size={17} />
            {tab === 'places' ? 'Thêm địa điểm' : 'Thêm mẫu'}
          </button>
        )}
      </div>
      {!editing && error && (
        <p role="alert" className="account-error">
          {error}
        </p>
      )}
      <div className="manage-list" aria-busy={busy}>
        {!visible.length && <p>{busy ? 'Đang tải…' : 'Chưa có kết quả.'}</p>}
        {visible.map((t) => (
          <article key={t.id}>
            <div>
              <strong>{t.name || t.title}</strong>
              <small>
                {tab === 'templates'
                  ? [t.music_name, t.tags, t.kind === 'shared' ? 'Link cộng đồng' : t.badge]
                      .filter(Boolean)
                      .join(' · ')
                  : tab === 'places'
                    ? t.address
                    : t.email}
              </small>
            </div>
            <span className={t.is_active || t.status === 'approved' ? 'on' : ''}>{status(t)}</span>
            <div className="manage-buttons">
              {tab === 'templates' ? (
                <>
                  <a href={t.capcut_url || t.tiktok_url} target="_blank" rel="noreferrer">
                    Mở
                  </a>
                  {!t.onlineOnly && (
                    <button
                      onClick={() => {
                        setEditing({ ...t, url: t.capcut_url || t.tiktok_url })
                        setError('')
                      }}
                    >
                      Sửa
                    </button>
                  )}
                  {t.localOnly ? (
                    <small>Chưa có trên website</small>
                  ) : (
                    <button disabled={busy} onClick={() => change(t, 'PATCH', { is_active: !t.is_active })}>
                      {t.is_active ? 'Ẩn mẫu' : 'Bật mẫu'}
                    </button>
                  )}
                </>
              ) : tab === 'places' ? (
                <>
                  <a href={t.gmap_url} target="_blank" rel="noreferrer">
                    Bản đồ
                  </a>
                  {t.tiktok_url && (
                    <a href={t.tiktok_url} target="_blank" rel="noreferrer">
                      Review
                    </a>
                  )}
                  {t.status === 'pending' && (
                    <button disabled={busy} onClick={() => change(t, 'PATCH', {})}>
                      Duyệt
                    </button>
                  )}
                  <button
                    disabled={busy}
                    className="remove-action"
                    onClick={() => {
                      if (confirm('Xóa ' + t.name + ' và các đánh giá trong Lovia?')) change(t, 'DELETE')
                    }}
                  >
                    Xóa
                  </button>
                </>
              ) : (
                <>
                  <select
                    aria-label={'Vai trò ' + t.name}
                    disabled={busy || !t.is_verified || t.id === user.id}
                    value={t.role}
                    onChange={(e) => {
                      if (
                        confirm('Đổi quyền của ' + t.email + ' và đăng xuất các phiên của tài khoản này?')
                      )
                        change(t, 'PATCH', { role: e.target.value, is_active: Boolean(t.is_active) })
                    }}
                  >
                    <option value="user">Người dùng</option>
                    <option value="admin">Quản trị</option>
                  </select>
                  <button
                    disabled={busy || !t.is_verified || t.id === user.id}
                    onClick={() => {
                      if (confirm((t.is_active ? 'Khóa ' : 'Mở khóa ') + t.email + '?'))
                        change(t, 'PATCH', { role: t.role, is_active: !t.is_active })
                    }}
                  >
                    {t.is_active ? 'Khóa' : 'Mở khóa'}
                  </button>
                </>
              )}
            </div>
          </article>
        ))}
      </div>
      {editing && (
        <Modal
          title={tab === 'places' ? 'Thêm địa điểm' : editing.id ? 'Sửa mẫu' : 'Thêm mẫu'}
          close={() => {
            setEditing(null)
            setError('')
          }}
        >
          <form className="account-form" onSubmit={submit}>
            {tab === 'templates' && editing.id && <MusicRange item={editing} />}
            {fields[tab].map(([key, label, type]) => (
              <label key={key}>
                {label}
                <input
                  required={key !== 'tiktok_url'}
                  type={type || 'text'}
                  step={type === 'number' ? 'any' : undefined}
                  name={key}
                  defaultValue={editing[key] ?? ''}
                  placeholder={
                    key === 'preview_url'
                      ? '/capcut/123.mp4'
                      : key === 'tags'
                        ? 'beat, happy, cặp đôi'
                        : undefined
                  }
                />
              </label>
            ))}
            {error && (
              <p role="alert" className="account-error">
                {error}
              </p>
            )}
            <button className="primary" disabled={busy}>
              Lưu thay đổi
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}
