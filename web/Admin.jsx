import React, { useState, useEffect, useRef } from 'react'
import { Plus, Search, Clapperboard, MapPin, Users, ArrowLeft, Play, Square, Inbox } from 'lucide-react'
import { restart, useMusicRange } from './musicRange'
import { rangeError } from '../shared/music-range'
import { api, Modal } from './ui'
import { send } from './Account'
import { normalize } from '../shared/search'

const tabs = {
  templates: ['Mẫu video', Clapperboard],
  pending: ['Chờ duyệt (Góc đóng góp)', Inbox],
  places: ['Địa điểm', MapPin],
  users: ['Tài khoản', Users],
}
const fields = {
  templates: [
    ['title', 'Tên mẫu'],
    ['url', 'Link mẫu CapCut hoặc TikTok', 'url'],
    ['preview_url', 'Ảnh bìa hoặc video xem trước'],
    ['media_url', 'Link bài hát hoặc video (.mp4 / .m4a) · Tùy chọn', 'url'],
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
function MusicRange({ item, file, preview }) {
  const player = useRef(null)
  const [start, setStart] = useState(String(item.music_start ?? 0))
  const [end, setEnd] = useState(String(item.music_end ?? ''))
  const [playing, setPlaying] = useState(false)
  const [error, setError] = useState('')
  const [length, setLength] = useState(null)
  const src =
    file ||
    item.audio_url ||
    (/^(?:https:\/\/|\/previews\/).+\.mp4(?:[?#]|$)/i.test(preview) ? preview : null)
  const source = src && /\.m4a(?:[?#]|$)/i.test(src) ? 'bài hát' : 'video'
  useEffect(() => {
    setLength(src && src === item.audio_url ? item.audio_duration : null)
    setPlaying(false)
    setError('')
  }, [src, item.audio_url, item.audio_duration])
  const from = Number(start)
  const to = end === '' ? null : Number(end)
  const invalid = rangeError(from, to, length, source)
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
      if (e.name !== 'AbortError')
        setError('Không phát được bản nghe thử. Hãy kiểm tra tệp ' + source + '.')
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
            placeholder={'Hết ' + source}
            value={end}
            onChange={(e) => update(setEnd, e.target.value)}
          />
        </label>
      </div>
      <small>
        Để trống mốc kết thúc để phát đến hết {source}
        {length ? ' (' + length.toLocaleString('vi-VN', { maximumFractionDigits: 2 }) + ' giây)' : ''}.
      </small>
      {src ? (
        <>
          <audio
            key={src}
            ref={player}
            src={src}
            preload={src.startsWith('https://') ? 'none' : 'metadata'}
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
  const [draft, setDraft] = useState({})
  const reviewing = tab === 'pending'
  const inputs = reviewing ? fields.templates : fields[tab]
  function edit(row) {
    setEditing(row)
    setDraft({ media_url: row.media_url || '', preview_url: row.preview_url || '' })
    setError('')
  }
  const [revision, reload] = useState(0)
  const endpoint = '/admin/' + tab
  useEffect(() => {
    const c = new AbortController()
    setBusy(true)
    api(endpoint, { signal: c.signal, cache: 'no-store' })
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
      [
        t.id,
        t.name,
        t.title,
        t.tags,
        t.email,
        t.address,
        t.category,
        t.music_name,
        t.capcut_url,
        t.tiktok_url,
        t.submissions?.map((s) => s.label).join(' '),
      ].join(' ')
    ).includes(normalize(filter))
  )
  async function change(row, method, body) {
    if (busy) return
    setBusy(true)
    setError('')
    setNotice('')
    try {
      await send(
        endpoint + (row.id ? '/' + encodeURIComponent(row.id) : '') + (reviewing ? '/approve' : ''),
        method,
        body
      )
      if (reviewing) {
        setNotice('Đã đăng “' + body.title + '” lên màn hình chính.')
      } else if (tab === 'templates' && body.music_start !== undefined) {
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
    for (const [key, , type] of inputs) if (type === 'number') values[key] = Number(values[key])
    if ((tab === 'templates' || reviewing) && editing.id) {
      values.music_start = Number(values.music_start)
      values.music_end = values.music_end === '' ? null : Number(values.music_end)
      const audio = e.currentTarget.querySelector('audio')
      const error = rangeError(
        values.music_start,
        values.music_end,
        audio?.duration || (!values.media_url && editing.audio_duration),
        /\.m4a(?:[?#]|$)/i.test(audio?.src) ? 'bài hát' : 'video'
      )
      if (error) return setError(error)
      audio?.pause()
      if (reviewing) return change(editing, 'POST', values)
      if (fields.templates.every(([k]) => values[k] === (editing[k] ?? '')))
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
      {reviewing && (
        <p className="manage-scope" role="status">
          {notice || 'Các link này đã có trong Góc đóng góp. Duyệt để đưa mẫu lên màn hình chính.'}
        </p>
      )}
      {tab === 'templates' && (
        <p className="manage-scope" role="status">
          {notice ||
            (globalVisibility
              ? 'Trạng thái ẩn hiện áp dụng cho mọi người dùng trên website.'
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
        {reviewing && (
          <button className="soft" disabled={busy} onClick={() => reload((n) => n + 1)}>
            Tải lại
          </button>
        )}
        {tab !== 'users' && !reviewing && (
          <button
            className="primary"
            onClick={() => {
              edit({ badge: 'Mới' })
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
                {reviewing
                  ? (t.submissions || [])
                      .map((s) => s.label)
                      .filter((label) => label !== t.title)
                      .join(' · ') || (t.capcut_url ? 'CapCut' : 'TikTok')
                  : tab === 'templates'
                    ? [t.music_name, t.tags, t.kind === 'shared' ? 'Link cộng đồng' : t.badge]
                        .filter(Boolean)
                        .join(' · ')
                    : tab === 'places'
                      ? t.address
                      : t.email}
              </small>
            </div>
            <span className={!reviewing && (t.is_active || t.status === 'approved') ? 'on' : ''}>
              {reviewing ? 'Chờ duyệt' : status(t)}
            </span>
            <div className="manage-buttons">
              {reviewing ? (
                <>
                  <a
                    href={t.capcut_url || t.tiktok_url}
                    target="_blank"
                    rel="noopener noreferrer nofollow ugc"
                  >
                    Mở mẫu
                  </a>
                  {t.media_url && (
                    <a href={t.media_url} target="_blank" rel="noopener noreferrer nofollow ugc">
                      Tệp
                    </a>
                  )}
                  <button
                    disabled={busy}
                    onClick={() =>
                      edit({
                        ...t,
                        url: t.capcut_url || t.tiktok_url,
                        tags: t.tags || 'romantic',
                        preview_url: t.preview_url || '/heart.svg',
                        badge: t.badge || 'Mới',
                      })
                    }
                  >
                    Duyệt &amp; Sửa
                  </button>
                </>
              ) : tab === 'templates' ? (
                <>
                  <a href={t.capcut_url || t.tiktok_url} target="_blank" rel="noreferrer">
                    Mở
                  </a>
                  {!t.onlineOnly && (
                    <button
                      onClick={() => {
                        edit({ ...t, url: t.capcut_url || t.tiktok_url })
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
          title={
            reviewing
              ? 'Duyệt & Sửa'
              : tab === 'places'
                ? 'Thêm địa điểm'
                : editing.id
                  ? 'Sửa mẫu'
                  : 'Thêm mẫu'
          }
          close={() => {
            setEditing(null)
            setError('')
          }}
        >
          <form className="account-form" onSubmit={submit}>
            {(tab === 'templates' || reviewing) && editing.id && (
              <MusicRange item={editing} file={draft.media_url} preview={draft.preview_url} />
            )}
            {reviewing && editing.submissions?.length > 1 && (
              <div className="submitted-media">
                {editing.submissions
                  .filter((s) => s.media_url)
                  .map((s) => (
                    <a
                      key={s.label}
                      href={s.media_url}
                      target="_blank"
                      rel="noopener noreferrer nofollow ugc"
                    >
                      Tệp của “{s.label}” ↗
                    </a>
                  ))}
              </div>
            )}
            {inputs.map(([key, label, type]) => (
              <label key={key}>
                {label}
                <input
                  required={!['tiktok_url', 'media_url'].includes(key)}
                  readOnly={reviewing && key === 'url'}
                  onBlur={
                    ['media_url', 'preview_url'].includes(key)
                      ? (e) => {
                          if (e.target.validity.valid) setDraft({ ...draft, [key]: e.target.value.trim() })
                        }
                      : undefined
                  }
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
              {reviewing ? 'Duyệt & Public lên màn hình chính' : 'Lưu thay đổi'}
            </button>
          </form>
        </Modal>
      )}
    </section>
  )
}
